// Site behaviour for every page. Everything here enhances markup that already works without it, and every
// block checks its elements exist, so pages only pay for what they contain.

/* ---------- forms ([data-contact-form], see ContactForm.astro) ---------- */
const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim());

/* ---------- spam check: Cloudflare Turnstile, inside FormGuard.astro ---------- */
type TurnstileApi = { render(el: HTMLElement, opts: Record<string, unknown>): string; reset(id: string): void };
// The normal widget fits down to about 278px (a 360px phone) but clips its text at 238px (a 320px phone), so narrow
// forms get the compact one. The container is 1px wide while hidden, so this measures the form around it.
const turnstileSize = (el: HTMLElement) => {
  const box = el.parentElement;
  if (!box) return 'normal';
  const s = getComputedStyle(box);
  const room = box.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
  return room < 270 ? 'compact' : 'normal';
};
let turnstileLoad: Promise<TurnstileApi> | null = null;
function loadTurnstile(): Promise<TurnstileApi> {
  turnstileLoad ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.onload = () => {
      const api = (window as unknown as { turnstile?: TurnstileApi }).turnstile;
      if (api) resolve(api);
      else reject(new Error('Turnstile missing'));
    };
    s.onerror = () => reject(new Error('Turnstile blocked'));
    document.head.append(s);
  });
  return turnstileLoad;
}

// One Turnstile widget per form. It stays invisible unless Cloudflare wants a tick; then it shows above the button,
// and `ask` explains why if a send is waiting. `token()` waits for a token: 15 seconds normally, or 3 minutes once
// the visitor has been asked to tick. A token works once, so `spend()` marks it used and the next `token()` asks
// Turnstile for a fresh one. Not re-checking straight after a send keeps the "thank you" on screen.
function guardFor(el: HTMLElement, ask: () => void) {
  let api: TurnstileApi | null = null;
  let id = '';
  let token = '';
  let spent = false;
  let started = false;
  let failure: Error | null = null;
  let waiters: { ok: (t: string) => void; fail: (e: Error) => void; arm: (ms: number) => void }[] = [];
  const settle = () => {
    if (!token && !failure) return;
    waiters.forEach((w) => (token ? w.ok(token) : w.fail(failure!)));
    waiters = [];
  };
  const start = () => {
    if (started) return;
    started = true;
    loadTurnstile().then(
      (t) => {
        api = t;
        id = t.render(el, {
          sitekey: el.dataset.sitekey,
          action: el.dataset.action,
          appearance: 'interaction-only',
          size: turnstileSize(el),
          // Follow the visitor's system appearance, as the rest of the site does.
          theme: 'auto',
          'response-field': false,
          callback: (t: string) => {
            token = t;
            settle();
          },
          'expired-callback': () => (token = ''),
          'error-callback': () => {
            token = '';
          },
          'before-interactive-callback': () => {
            el.toggleAttribute('data-asking', true);
            if (!waiters.length) return;
            waiters.forEach((w) => w.arm(180_000));
            ask();
          },
        });
      },
      (e: Error) => {
        failure = e;
        settle();
      },
    );
  };
  return {
    start,
    token(): Promise<string> {
      start();
      if (spent && api && id) {
        spent = false;
        token = '';
        el.toggleAttribute('data-asking', false);
        api.reset(id);
      }
      if (token) return Promise.resolve(token);
      if (failure) return Promise.reject(failure);
      return new Promise((ok, fail) => {
        let timer = 0;
        const w = {
          ok: (t: string) => (clearTimeout(timer), ok(t)),
          fail: (e: Error) => (clearTimeout(timer), fail(e)),
          arm: (ms: number) => {
            clearTimeout(timer);
            timer = window.setTimeout(() => {
              waiters = waiters.filter((x) => x !== w);
              fail(new Error('Turnstile timed out'));
            }, ms);
          },
        };
        // Already showing the tick box: give the visitor time, and say why the send is waiting.
        if (el.hasAttribute('data-asking')) {
          w.arm(180_000);
          ask();
        } else w.arm(15_000);
        waiters.push(w);
      });
    },
    spend() {
      token = '';
      spent = true;
    },
  };
}

document.querySelectorAll<HTMLFormElement>('[data-contact-form]').forEach((form) => {
  const status = form.querySelector<HTMLElement>('[data-status]')!;
  const submit = form.querySelector<HTMLButtonElement>('[data-submit]')!;
  const label = form.querySelector<HTMLElement>('[data-submit-label]')!;
  const idle = label.textContent;
  const direct = form.dataset.direct ?? 'try again later.';
  const required = [...form.querySelectorAll<HTMLInputElement>('input[required], textarea[required]')];
  // The "sent" panel straight after the form (Sent.astro). "Change it and send again" brings the form back,
  // answers and all, with the email address selected.
  const sent = form.nextElementSibling instanceof HTMLElement && form.nextElementSibling.matches('[data-sent]') ? form.nextElementSibling : null;
  const emailField = form.querySelector<HTMLInputElement>('input[type="email"]');
  sent?.querySelector('[data-sent-again]')?.addEventListener('click', () => {
    sent.hidden = true;
    form.hidden = false;
    emailField?.focus();
    emailField?.select();
  });

  function check(el: HTMLInputElement) {
    const v = el.value.trim();
    const ok = el.type === 'email' ? emailOk(v) : v.length > 1;
    el.setAttribute('aria-invalid', String(!ok));
    return ok;
  }
  required.forEach((el) => {
    el.addEventListener('blur', () => el.value && check(el));
    el.addEventListener('input', () => el.getAttribute('aria-invalid') === 'true' && check(el));
  });

  function say(html: string, tone: 'ok' | 'warn') {
    status.innerHTML = html;
    status.dataset.tone = tone;
    status.hidden = false;
  }

  const checkEl = form.querySelector<HTMLElement>('[data-turnstile]');
  const guard = checkEl
    ? guardFor(checkEl, () => say('Cloudflare would like a quick check that you’re a person: please tick the box above the button.', 'warn'))
    : null;
  if (guard) {
    // Start the check as the form comes near, so its token is ready by the time the button is pressed.
    const near = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        near.disconnect();
        guard.start();
      },
      { rootMargin: '600px 0px' },
    );
    near.observe(form);
    form.addEventListener('focusin', () => guard.start(), { once: true });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const bad = required.filter((el) => !check(el));
    if (bad.length) {
      say('Please fill in the fields marked above.', 'warn');
      bad[0].focus();
      return;
    }
    const endpoint = form.dataset.endpoint;
    if (!endpoint) {
      say(`This form isn't connected yet, so nothing was sent. Please ${direct}`, 'warn');
      return;
    }
    submit.disabled = true;
    label.textContent = 'Sending…';
    try {
      const body = new FormData(form);
      if (guard) body.set('cf-turnstile-response', await guard.token());
      const res = await fetch(endpoint, { method: 'POST', body, headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(String(res.status));
      if (sent) {
        status.hidden = true;
        sent.querySelectorAll('[data-sent-email]').forEach((el) => (el.textContent = emailField?.value.trim() ?? ''));
        form.hidden = true;
        sent.hidden = false;
        sent.focus();
      } else {
        form.reset();
        say('Sent. Thank you.', 'ok');
      }
    } catch {
      say(`Sorry, that didn't send. Please try again, or ${direct}`, 'warn');
    } finally {
      guard?.spend();
      submit.disabled = false;
      label.textContent = idle;
    }
  });
});
