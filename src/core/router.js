
/**
 * Natural Labs OS
 * CORE — SPA Router
 *
 * Centralized client-side navigation.
 */

class Router {
  #routes = [];
  #guards = [];
  #outlet = null;
  #fallback = null;
  #cleanup = null;
  #initialized = false;
  #navigationId = 0;
  #currentRoute = null;

  /**
   * Initializes the router.
   */
  init({ outlet, routes, fallback }) {
    if (this.#initialized) {
      return;
    }

    if (!(outlet instanceof HTMLElement)) {
      throw new Error('Invalid router outlet.');
    }

    this.#outlet = outlet;
    this.#fallback = fallback;

    this.#routes = routes.map((route) => ({
      ...route,
      segments: this.#getSegments(route.path),
    }));

    window.addEventListener(
      'popstate',
      this.#handlePopState
    );

    document.addEventListener(
      'click',
      this.#handleLinkClick
    );

    this.#initialized = true;

    return this.#resolve();
  }

  /**
   * Navigates to an internal route.
   */
  navigate(path, { replace = false } = {}) {
    if (!this.#initialized) {
      throw new Error('Router is not initialized.');
    }

    const url = new URL(
      path,
      window.location.href
    );

    if (url.origin !== window.location.origin) {
      throw new Error(
        'External navigation is not supported.'
      );
    }

    const destination =
      url.pathname + url.search + url.hash;

    const current =
      window.location.pathname +
      window.location.search +
      window.location.hash;

    if (destination === current && !replace) {
      return Promise.resolve();
    }

    if (replace) {
      window.history.replaceState(
        null,
        '',
        destination
      );
    } else {
      window.history.pushState(
        null,
        '',
        destination
      );
    }

    return this.#resolve();
  }

  /**
   * Replaces the current history entry.
   */
  replace(path) {
    return this.navigate(path, {
      replace: true,
    });
  }

  /**
   * Navigates through browser history.
   */
  back() {
    window.history.back();
  }

  forward() {
    window.history.forward();
  }

  /**
   * Returns the current route context.
   */
  getCurrentRoute() {
    return this.#currentRoute;
  }

  /**
   * Registers a global navigation guard.
   *
   * Guard results:
   * true      — Allow navigation.
   * false     — Deny navigation.
   * string    — Redirect to another route.
   */
  beforeEach(guard) {
    if (typeof guard !== 'function') {
      throw new TypeError(
        'Route guard must be a function.'
      );
    }

    this.#guards.push(guard);

    return () => {
      this.#guards = this.#guards.filter(
        (item) => item !== guard
      );
    };
  }

  /**
   * Re-renders the current route.
   */
  refresh() {
    return this.#resolve();
  }

  /** Disposes sensitive page content without removing router listeners. */
  suspend() {
    if (!this.#initialized) return;
    this.#navigationId++;
    this.#disposePage();
    this.#currentRoute = null;
    this.#outlet.replaceChildren();
  }

  /**
   * Stops the router and removes listeners.
   */
  destroy() {
    if (!this.#initialized) {
      return;
    }

    this.#navigationId++;

    window.removeEventListener(
      'popstate',
      this.#handlePopState
    );

    document.removeEventListener(
      'click',
      this.#handleLinkClick
    );

    this.#disposePage();

    this.#routes = [];
    this.#guards = [];
    this.#currentRoute = null;
    this.#fallback = null;
    this.#outlet = null;
    this.#initialized = false;
  }

  /**
   * Converts a route path into segments.
   */
  #getSegments(path) {
    return path
      .split('/')
      .filter(Boolean);
  }

  /**
   * Matches a URL against registered routes.
   */
  #matchRoute(pathname) {
    const segments =
      this.#getSegments(pathname);

    for (const route of this.#routes) {
      if (
        route.segments.length !== segments.length
      ) {
        continue;
      }

      const params = Object.create(null);
      let matched = true;

      for (
        let index = 0;
        index < route.segments.length;
        index++
      ) {
        const expected = route.segments[index];
        const actual = segments[index];

        if (expected.startsWith(':')) {
          params[expected.slice(1)] =
            decodeURIComponent(actual);
        } else if (expected !== actual) {
          matched = false;
          break;
        }
      }

      if (matched) {
        return {
          route,
          params,
        };
      }
    }

    return null;
  }

  /**
   * Resolves the current browser location.
   */
  async #resolve(redirectCount = 0) {
    const navigationId = ++this.#navigationId;

    this.#disposePage();
    this.#currentRoute = null;

    this.#outlet.textContent = 'Cargando...';

    try {
      if (redirectCount > 10) {
        throw new Error(
          'Maximum route redirects exceeded.'
        );
      }

      const url = new URL(window.location.href);

      const match =
        this.#matchRoute(url.pathname);

      const route =
        match?.route ?? this.#fallback;

      if (!route) {
        throw new Error(
          'No fallback route configured.'
        );
      }

      const context = Object.freeze({
        name: route.name,
        path: url.pathname,
        params: Object.freeze(
          match?.params ?? {}
        ),
        query: new URLSearchParams(
          url.search
        ),
        hash: url.hash,
        meta: Object.freeze({
          ...route.meta,
        }),
      });

      // Global and route-specific guards.

      const guards = [
        ...this.#guards,
        ...(route.guards ?? []),
      ];

      for (const guard of guards) {
        const result = await guard(context);

        if (
          navigationId !== this.#navigationId
        ) {
          return;
        }

        if (result === false) {
          this.#renderAccessDenied();
          return;
        }

        if (typeof result === 'string') {
          const redirectUrl = new URL(
            result,
            window.location.href
          );

          if (
            redirectUrl.origin !==
            window.location.origin
          ) {
            throw new Error(
              'Invalid route redirect.'
            );
          }

          window.history.replaceState(
            null,
            '',
            redirectUrl.pathname +
              redirectUrl.search +
              redirectUrl.hash
          );

          return this.#resolve(
            redirectCount + 1
          );
        }
      }

      // Prepare the page before mounting it.

      const page = await route.render(context);

      // Ignore outdated asynchronous navigation.

      if (
        navigationId !== this.#navigationId
      ) {
        return;
      }

      if (!(page instanceof HTMLElement)) {
        throw new TypeError(
          'Route render must return an HTMLElement.'
        );
      }

      this.#outlet.replaceChildren(page);

      this.#currentRoute = context;

      document.title = route.title
        ? `${route.title} | Natural Labs OS`
        : 'Natural Labs OS';

      if (typeof route.mount === 'function') {
        const cleanup = route.mount(
          page,
          context
        );

        if (typeof cleanup === 'function') {
          this.#cleanup = cleanup;
        }
      }

      window.scrollTo(0, 0);

      const heading = page.querySelector('h1');

      if (heading) {
        heading.setAttribute('tabindex', '-1');
        heading.focus();
      }

      window.dispatchEvent(
        new CustomEvent('nlos:route-change', {
          detail: context,
        })
      );
    } catch (error) {
      if (
        navigationId !== this.#navigationId
      ) {
        return;
      }

      this.#currentRoute = null;

      console.error(
        '[Natural Labs OS] Router error:',
        error
      );

      this.#renderError();
    }
  }

  /**
   * Removes resources from the previous page.
   */
  #disposePage() {
    const cleanup = this.#cleanup;

    this.#cleanup = null;

    if (typeof cleanup === 'function') {
      try {
        cleanup();
      } catch (error) {
        console.error(
          '[Natural Labs OS] Page cleanup error:',
          error
        );
      }
    }
  }

  #renderAccessDenied() {
    this.#disposePage();

    document.title =
      'Acceso denegado | Natural Labs OS';

    this.#outlet.innerHTML = `
      <section class="animate-fade-in">
        <h1>Acceso denegado</h1>
        <p>No puedes acceder a esta página.</p>
        <a href="/" data-link>
          Volver al inicio
        </a>
      </section>
    `;
  }

  #renderError() {
    this.#disposePage();

    document.title =
      'Error | Natural Labs OS';

    this.#outlet.innerHTML = `
      <section class="animate-fade-in">
        <h1>No se pudo cargar la página</h1>
        <p>Intenta navegar nuevamente.</p>
        <a href="/" data-link>
          Volver al inicio
        </a>
      </section>
    `;
  }

  /**
   * Handles browser back and forward navigation.
   */
  #handlePopState = () => {
    void this.#resolve();
  };

  /**
   * Intercepts explicitly registered SPA links.
   */
  #handleLinkClick = (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    if (!(event.target instanceof Element)) {
      return;
    }

    const link = event.target.closest(
      'a[data-link][href]'
    );

    if (!link) {
      return;
    }

    if (
      link.hasAttribute('download') ||
      (link.target && link.target !== '_self')
    ) {
      return;
    }

    const url = new URL(
      link.href,
      window.location.href
    );

    if (
      url.origin !== window.location.origin
    ) {
      return;
    }

    event.preventDefault();

    void this.navigate(
      url.pathname + url.search + url.hash
    );
  };
}

export const router = new Router();
