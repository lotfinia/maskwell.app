// Site behaviour for every page. Everything here enhances markup that already works without it, and every
// block checks its elements exist, so pages only pay for what they contain.

/* ---------- interactive hero Safari demo ([data-demo]) ---------- */
document.querySelectorAll<HTMLElement>('[data-demo]').forEach((demo) => {
  const toggle = demo.querySelector<HTMLButtonElement>('[data-demo-toggle]');
  const popover = demo.querySelector<HTMLElement>('[data-demo-popover]');
  const emailEl = demo.querySelector<HTMLElement>('[data-demo-email]');
  const existingEl = demo.querySelector<HTMLElement>('[data-demo-existing]');
  const toastEl = demo.querySelector<HTMLElement>('[data-demo-toast]');
  const reuseBtn = demo.querySelector<HTMLButtonElement>('[data-demo-reuse]');
  const newBtn = demo.querySelector<HTMLButtonElement>('[data-demo-new]');
  const caption = demo.querySelector<HTMLElement>('[data-demo-caption]');
  if (!toggle || !popover || !emailEl || !existingEl || !toastEl || !reuseBtn || !newBtn) return;

  if (caption) caption.hidden = false;

  const addresses = [
    'cedar.finch482@fastmail.com',
    'quiet.otter917@fastmail.com',
    'mossy.wren305@fastmail.com',
    'amber.birch640@fastmail.com',
  ];
  let idx = 0;

  const setOpen = (open: boolean) => {
    popover.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  };

  toggle.addEventListener('click', () => setOpen(Boolean(popover.hidden)));

  reuseBtn.addEventListener('click', () => {
    emailEl.textContent = addresses[idx];
    toastEl.innerHTML = 'Reused &amp; copied · <code>northwoodbooks.shop</code>';
    setOpen(false);
    toggle.focus();
  });

  newBtn.addEventListener('click', () => {
    idx = (idx + 1) % addresses.length;
    const next = addresses[idx];
    emailEl.textContent = next;
    existingEl.textContent = next;
    toastEl.innerHTML = 'New address copied · tagged <code>northwoodbooks.shop</code>';
    setOpen(false);
    toggle.focus();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !popover.hidden) {
      setOpen(false);
      toggle.focus();
    }
  });
  document.addEventListener('click', (e) => {
    const target = e.target;
    if (!popover.hidden && target instanceof Node && !popover.contains(target) && !toggle.contains(target)) {
      setOpen(false);
    }
  });
});

/* ---------- forms ([data-form], see WaitlistForm.astro) ---------- */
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

document.querySelectorAll<HTMLFormElement>('[data-form]').forEach((form) => {
  const status = form.querySelector<HTMLElement>('[data-status]')!;
  const submit = form.querySelector<HTMLButtonElement>('[data-submit]')!;
  const label = form.querySelector<HTMLElement>('[data-submit-label]')!;
  const idle = label.textContent;
  const direct = form.dataset.direct ?? 'try again later.';
  const required = [...form.querySelectorAll<HTMLInputElement>('input[required], textarea[required]')];
  // The "sent" panel straight after the form (Sent.astro). "Change it" brings the form back,
  // answers and all, with the email address selected.
  const sent = form.nextElementSibling instanceof HTMLElement && form.nextElementSibling.matches('[data-sent]') ? form.nextElementSibling : null;
  const emailField = form.querySelector<HTMLInputElement>('input[type="email"]');

  sent?.querySelector('[data-sent-again]')?.addEventListener('click', () => {
    sent.hidden = true;
    form.hidden = false;
    emailField?.focus();
    emailField?.select();
  });

  function errorSlotFor(el: HTMLInputElement) {
    return form.querySelector<HTMLElement>(`[data-error="${el.name}"]`);
  }

  function check(el: HTMLInputElement, showEmpty = true) {
    const v = el.value.trim();
    const slot = errorSlotFor(el);
    if (!v) {
      if (!showEmpty) {
        el.removeAttribute('aria-invalid');
        if (slot) slot.textContent = '';
        return true;
      }
      el.setAttribute('aria-invalid', 'true');
      if (slot) slot.textContent = el.type === 'email' ? 'Enter an email address, such as name@example.com.' : 'This field is required.';
      return false;
    }
    const ok = el.type === 'email' ? emailOk(v) : v.length > 1;
    el.setAttribute('aria-invalid', String(!ok));
    if (slot) {
      slot.textContent = ok
        ? ''
        : el.type === 'email'
          ? 'That doesn’t look like a valid email address (try name@example.com).'
          : 'Please enter a valid value.';
    }
    return ok;
  }

  required.forEach((el) => {
    el.addEventListener('blur', () => check(el, false));
    el.addEventListener('input', () => el.getAttribute('aria-invalid') === 'true' && check(el, true));
  });

  function say(html: string, tone: 'ok' | 'warn') {
    status.dataset.tone = tone;
    status.innerHTML = html;
  }

  function clearStatus() {
    status.textContent = '';
    delete status.dataset.tone;
  }

  const checkEl = form.querySelector<HTMLElement>('[data-turnstile]');
  const guard = checkEl
    ? guardFor(checkEl, () => {
        label.textContent = 'Waiting for check…';
        say('Cloudflare would like a quick check that you’re a person: complete the check to continue.', 'warn');
      })
    : null;
  // Turnstile loads only once the visitor starts using the form, never just because the page was opened: the
  // Privacy Policy says so. A token is usually ready within a second or two, well before the button is pressed.
  if (guard) {
    form.addEventListener('focusin', () => guard.start(), { once: true });
    form.addEventListener('pointerdown', () => guard.start(), { once: true });
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearStatus();
    const bad = required.filter((el) => !check(el, true));
    if (bad.length) {
      bad[0].focus();
      return;
    }
    const endpoint = form.dataset.endpoint;
    if (!endpoint) {
      say(`The waitlist isn’t connected yet, so nothing was saved. To join, please ${direct}`, 'warn');
      return;
    }
    submit.disabled = true;
    label.textContent = 'Joining…';
    try {
      const body = new FormData(form);
      if (guard) body.set('cf-turnstile-response', await guard.token());
      const res = await fetch(endpoint, { method: 'POST', body, headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(String(res.status));
      if (sent) {
        clearStatus();
        sent.querySelectorAll('[data-sent-email]').forEach((el) => (el.textContent = emailField?.value.trim() ?? ''));
        form.hidden = true;
        sent.hidden = false;
        sent.focus();
      } else {
        form.reset();
        say('You’re on the list. Thank you.', 'ok');
      }
    } catch {
      say(`Sorry, that didn’t go through. Please try again, or ${direct}`, 'warn');
    } finally {
      guard?.spend();
      submit.disabled = false;
      label.textContent = idle;
    }
  });
});
