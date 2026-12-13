<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { publicRoutes, publicSite } from '#lib/config/public.ts';
  import { SITE_DESCRIPTION, canonicalOrigin, structuredData } from '#lib/seo.ts';
  import { page } from '$app/state';
  import UpcomingBillsWidget from '#lib/components/dashboard/UpcomingBillsWidget.svelte';
  import { PLANS, formatCurrency, type PlanTier } from '@finance-owl/shared';

  // The marketing copy here is bespoke, but the prices are not: read them
  // from the same PLANS table billing enforces so this page cannot advertise
  // a number checkout will not honour.
  const planPrice = (tier: PlanTier) =>
    PLANS[tier].monthlyPrice === 0 ? '$0' : formatCurrency(PLANS[tier].monthlyPrice);

  onMount(() => {
    // Tell the app.html bootstrap that hydration happened, so it stops its
    // failsafe from tearing the `js` class back off <html>.
    window.__foHydrated?.();
  });

  let mobileNavOpen = $state(false);

  // The sticky header holds the mobile menu in flow, so close it and let the
  // page settle before scrolling: closing it mid-scroll shifts every section up
  // by the menu's height and hides the heading behind the header.
  async function scrollTo(id: string) {
    mobileNavOpen = false;
    await tick();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  }

  const TITLE = 'Finance Owl: private personal finance and budgeting app';
  const currentYear = new Date().getFullYear();

  // ── Demo data for the hero ────────────────────────────────────────
  // Made-up bills, dated relative to today so the real widget's "in N days"
  // labels read true. Dates use the UTC calendar day because that is how
  // UpcomingBillsWidget computes "today", so server and browser agree.
  const DAY_MS = 86_400_000;
  const REMINDER_DAYS = 3; // the backend's DEFAULT_BILL_REMINDER_DAYS_BEFORE
  const todayUtc = Date.parse(new Date().toISOString().slice(0, 10) + 'T00:00:00Z');
  const isoInDays = (days: number) => new Date(todayUtc + days * DAY_MS).toISOString().slice(0, 10);

  const demoBills = [
    { name: 'Electric', estimatedAmount: 86.4, expectedDate: isoInDays(1) },
    { name: 'Rent', estimatedAmount: 1450, expectedDate: isoInDays(3) },
    { name: 'Streaming', estimatedAmount: 15.49, expectedDate: isoInDays(5) },
    { name: 'Car insurance', estimatedAmount: 132, expectedDate: isoInDays(9) },
    { name: 'Gym', estimatedAmount: 39, expectedDate: isoInDays(12) },
  ];
  const demoTotal = demoBills.reduce((sum, bill) => sum + bill.estimatedAmount, 0);

  const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
  const stripDays = Array.from({ length: 14 }, (_, offset) => {
    const day = new Date(todayUtc + offset * DAY_MS);
    const iso = day.toISOString().slice(0, 10);
    const amount = demoBills
      .filter((bill) => bill.expectedDate === iso)
      .reduce((sum, bill) => sum + bill.estimatedAmount, 0);
    return { iso, offset, weekday: WEEKDAYS[day.getUTCDay()], date: day.getUTCDate(), amount };
  });
  const largestDay = Math.max(...stripDays.map((day) => day.amount));
  // Square-root scale so a $15 bill is still visible beside rent.
  const barHeight = (amount: number) =>
    amount === 0 ? 0 : Math.max(14, Math.round(Math.sqrt(amount / largestDay) * 100));

  const features = [
    {
      name: 'Subscription tracker',
      body: 'Spot recurring charges, review subscription history, and see what is quietly draining your budget each month.',
    },
    {
      name: 'Budgets',
      body: 'A budget per category. Unspent money can roll over, and suggestions come from what you actually spend.',
    },
    {
      name: 'Savings goals',
      body: 'Set a target and a date, log what you put aside, and see how far along each goal is.',
    },
    {
      name: 'Bank sync and import',
      body: 'Connect your accounts through Plaid, or import a CSV export from your bank instead.',
    },
    {
      name: 'Shared households',
      body: 'Invite a partner or roommate with a code, and choose which accounts they can see.',
    },
    {
      name: 'Spending insights',
      body: 'Trends, category changes and practical recommendations, so decisions take less guesswork.',
    },
  ];

  const navLinks = [
    { id: 'features', label: 'Features' },
    { id: 'how-it-works', label: 'How it works' },
    { id: 'pricing', label: 'Pricing' },
  ];
</script>

<svelte:head>
  <title>{TITLE}</title>
  <meta name="description" content={SITE_DESCRIPTION} />
  <meta property="og:title" content={TITLE} />
  <meta property="og:description" content={SITE_DESCRIPTION} />
  <meta name="twitter:title" content={TITLE} />
  <meta name="twitter:description" content={SITE_DESCRIPTION} />
  <!-- Static JSON from our own constants; "<" is escaped so no value can close the tag. -->
  {@html `<script type="application/ld+json">${JSON.stringify(
    structuredData(canonicalOrigin(publicSite.siteUrl, page.url)),
  ).replace(/</g, '\\u003c')}</script>`}
  <link
    rel="preload"
    href="/fonts/big-shoulders-display-latin.woff2"
    as="font"
    type="font/woff2"
    crossorigin="anonymous"
  />
  <link
    rel="preload"
    href="/fonts/public-sans-latin.woff2"
    as="font"
    type="font/woff2"
    crossorigin="anonymous"
  />
</svelte:head>

<div class="night">
  <a href="#main-content" class="skip-link">Skip to content</a>

  <header class="masthead">
    <nav aria-label="Main">
      <div class="masthead-row">
        <a href="/" class="wordmark">
          <svg class="owl-mark" viewBox="0 0 32 32" aria-hidden="true">
            <!-- Head with ear tufts -->
            <path
              d="M5 5.5 11 10c3.2-1.4 6.8-1.4 10 0l6-4.5-.6 11.2C26.2 24 21.7 28.5 16 28.5S5.8 24 5.6 16.7Z"
              fill="var(--fo-moon)"
            />
            <!-- Eyes: the owl's amber is the page's only accent -->
            <circle cx="11.6" cy="16.4" r="4.3" fill="var(--fo-owl)" />
            <circle cx="20.4" cy="16.4" r="4.3" fill="var(--fo-owl)" />
            <circle cx="11.6" cy="16.6" r="1.9" fill="var(--fo-night)" />
            <circle cx="20.4" cy="16.6" r="1.9" fill="var(--fo-night)" />
            <path d="m14.6 21.4 1.4 2.4 1.4-2.4Z" fill="var(--fo-night)" />
          </svg>
          <span translate="no">Finance Owl</span>
        </a>

        <ul class="nav-links">
          {#each navLinks as link (link.id)}
            <li>
              <button type="button" class="nav-link" onclick={() => scrollTo(link.id)}>
                {link.label}
              </button>
            </li>
          {/each}
        </ul>

        <div class="nav-actions">
          <a href="/auth/login" class="nav-link">Sign in</a>
          <a href="/auth/register" class="btn btn-owl btn-small">Get started free</a>
        </div>

        <button
          class="menu-toggle"
          onclick={() => (mobileNavOpen = !mobileNavOpen)}
          aria-label="Toggle menu"
          aria-expanded={mobileNavOpen}
          aria-controls="mobile-nav"
          type="button"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          >
            {#if mobileNavOpen}
              <path d="M6 18 18 6M6 6l12 12" />
            {:else}
              <path d="M4 7h16M4 12h16M4 17h16" />
            {/if}
          </svg>
        </button>
      </div>

      {#if mobileNavOpen}
        <div id="mobile-nav" class="mobile-nav">
          {#each navLinks as link (link.id)}
            <button
              type="button"
              class="mobile-link"
              onclick={() => scrollTo(link.id)}
            >
              {link.label}
            </button>
          {/each}
          <a href="/auth/login" class="mobile-link">Sign in</a>
          <a href="/auth/register" class="btn btn-owl">Get started free</a>
        </div>
      {/if}
    </nav>
  </header>

  <main id="main-content">
    <!-- Hero: the one job, and the app doing it -->
    <section class="hero">
      <div>
        <h1>See every bill before it leaves your account.</h1>
        <p class="lede">
          Finance Owl spots the charges that repeat, lays the next ones out on a calendar, and flags
          each one in the three days before it is due. Budgets and spending live in the same place.
        </p>
        <div class="actions">
          <a href="/auth/register" class="btn btn-owl">Get started free</a>
          <button type="button" class="btn btn-quiet" onclick={() => scrollTo('how-it-works')}>
            How it works
          </button>
        </div>
        <p class="fine">
          Open source under GPL-3.0, with read-only access to the banks you link. Run it on our
          servers or your own.
        </p>
      </div>

      <figure class="ledger">
        <div class="ledger-head">
          <h2>Next 14 days</h2>
          <p class="ledger-total">{formatCurrency(demoTotal)} due</p>
        </div>

        <!-- Same demo bills as the widget below, plotted by day. Hidden from
             assistive tech because the widget's list carries the same facts. -->
        <ol class="strip" aria-hidden="true">
          {#each stripDays as day (day.iso)}
            <li
              class="day"
              class:today={day.offset === 0}
              class:soon={day.amount > 0 && day.offset <= REMINDER_DAYS}
            >
              <span class="well">
                {#if day.amount > 0}
                  <span class="bar" style="--h: {barHeight(day.amount)}%; --i: {day.offset}"></span>
                {/if}
              </span>
              <span class="weekday">{day.weekday}</span>
              <span class="date">{day.date}</span>
            </li>
          {/each}
        </ol>
        <p class="strip-key">Due within three days</p>

        <div class="widget-slot">
          <UpcomingBillsWidget bills={demoBills} />
        </div>

        <figcaption>
          Demo data. These bills are made up for this page and shown in Finance Owl's own Upcoming
          Bills widget, as it appears on your dashboard.
        </figcaption>
      </figure>
    </section>

    <!-- The product itself, narrated -->
    <section class="section section-raised" aria-labelledby="demo-heading">
      <div class="section-head">
        <h2 id="demo-heading">See it in 38 seconds</h2>
        <p>Your budget, spending and savings goals in one dashboard.</p>
      </div>
      <!-- The captions are burned into the video itself. -->
      <!-- svelte-ignore a11y_media_has_caption -->
      <video
        src="/videos/finance-owl-demo.mp4"
        controls
        playsinline
        preload="metadata"
        aria-label="Finance Owl demo video"
        class="demo-video"
      ></video>
    </section>

    <!-- Features -->
    <section id="features" class="section">
      <div class="section-head">
        <h2>What it keeps watch over</h2>
        <p>
          Bills are the start. The rest of your money sits beside them, so one weekly look covers
          it.
        </p>
      </div>
      <dl class="feature-list">
        {#each features as feature (feature.name)}
          <div class="feature">
            <dt>{feature.name}</dt>
            <dd>{feature.body}</dd>
          </div>
        {/each}
      </dl>
    </section>

    <!-- How it works: a real sequence, so it is numbered -->
    <section id="how-it-works" class="section section-raised">
      <div class="section-head">
        <h2>How it works</h2>
        <p>Start with manual tracking today, then connect more as your setup grows.</p>
      </div>
      <ol class="steps">
        <li class="step">
          <span class="step-number" aria-hidden="true">1</span>
          <h3>Add your accounts</h3>
          <p>
            Link banks and cards where account linking is turned on for your workspace, or start
            with manual accounts right away.
          </p>
        </li>
        <li class="step">
          <span class="step-number" aria-hidden="true">2</span>
          <h3>It finds what repeats</h3>
          <p>
            Every Sunday it reads your transactions again for recurring charges and dates the next
            one for each.
          </p>
        </li>
        <li class="step">
          <span class="step-number" aria-hidden="true">3</span>
          <h3>It flags what is due</h3>
          <p>
            Bills due in the next three days stand out on your dashboard, so a weekly look shows
            what is about to leave your account.
          </p>
        </li>
      </ol>
    </section>

    <!-- Why -->
    <section class="section">
      <div class="section-head">
        <h2>Built for the weekly check-in</h2>
        <p>
          It focuses on what people come back to every week: reviewing spending, adjusting budgets
          and keeping money decisions in one place.
        </p>
      </div>
      <div class="reasons">
        <div class="reason">
          <h3>One connected view</h3>
          <p>
            Balances, budgets and transactions together, instead of bouncing between spreadsheets,
            banking apps and notes.
          </p>
        </div>
        <div class="reason">
          <h3>Quick to scan</h3>
          <p>
            Recent activity, budget progress and recurring spend stay easy to read, so a check-in
            takes minutes.
          </p>
        </div>
        <div class="reason">
          <h3>Security you can see</h3>
          <p>
            Read-only account access, strong sign-in options and clear privacy controls are part of
            the product, not footnotes.
          </p>
        </div>
      </div>
    </section>

    <!-- Pricing -->
    <section id="pricing" class="section section-raised">
      <div class="section-head">
        <h2>Pricing</h2>
        <p>Start free, and upgrade when you want the full toolkit or a household plan you share.</p>
      </div>

      <div class="plans">
        <div class="plan">
          <h3>Free</h3>
          <p class="plan-for">For getting started</p>
          <p class="price"><span>{planPrice('free')}</span> /month</p>
          <ul class="plan-features">
            {#each ['Link up to 2 accounts', 'Basic budget tracking', 'Subscription detection', '3 months of transaction history', 'Mobile app access'] as feature}
              <li>{feature}</li>
            {/each}
          </ul>
          <a href="/auth/register" class="btn btn-line">Get started free</a>
        </div>

        <div class="plan plan-featured">
          <p class="plan-flag">Most popular</p>
          <h3>Pro</h3>
          <p class="plan-for">For people who want the full toolkit</p>
          <p class="price"><span>{planPrice('pro')}</span> /month</p>
          <ul class="plan-features">
            {#each ['Unlimited linked accounts', 'AI spending insights', 'Subscription tracking', 'Full transaction history', 'Custom categories and CSV export', 'Priority support'] as feature}
              <li>{feature}</li>
            {/each}
          </ul>
          <a href="/auth/register" class="btn btn-owl">Start with Pro</a>
        </div>

        <div class="plan">
          <h3>Premium</h3>
          <p class="plan-for">For households planning together</p>
          <p class="price"><span>{planPrice('premium')}</span> /month</p>
          <ul class="plan-features">
            {#each ['Everything in Pro', 'Household sharing for up to 10 members', 'Shared budgets and goals', 'API access', 'Dedicated support'] as feature}
              <li>{feature}</li>
            {/each}
          </ul>
          <a href="/auth/register" class="btn btn-line">Explore Premium</a>
        </div>
      </div>
    </section>

    <!-- Final call to action -->
    <section class="closing">
      <h2>Start with this month's bills.</h2>
      <p>
        Add the ones you already know about. Finance Owl fills in the rest as it reads your
        accounts.
      </p>
      <a href="/auth/register" class="btn btn-owl">Get started free</a>
      <p class="fine">Free forever plan available. No credit card required.</p>
    </section>
  </main>

  <footer class="footer">
    <div class="footer-grid">
      <div class="footer-brand">
        <a href="/" class="wordmark">
          <svg class="owl-mark" viewBox="0 0 32 32" aria-hidden="true">
            <path
              d="M5 5.5 11 10c3.2-1.4 6.8-1.4 10 0l6-4.5-.6 11.2C26.2 24 21.7 28.5 16 28.5S5.8 24 5.6 16.7Z"
              fill="var(--fo-moon)"
            />
            <circle cx="11.6" cy="16.4" r="4.3" fill="var(--fo-owl)" />
            <circle cx="20.4" cy="16.4" r="4.3" fill="var(--fo-owl)" />
            <circle cx="11.6" cy="16.6" r="1.9" fill="var(--fo-night-deep)" />
            <circle cx="20.4" cy="16.6" r="1.9" fill="var(--fo-night-deep)" />
            <path d="m14.6 21.4 1.4 2.4 1.4-2.4Z" fill="var(--fo-night-deep)" />
          </svg>
          <span translate="no">Finance Owl</span>
        </a>
        <p>Bills, budgets and spending, watched over in one place.</p>
      </div>

      <div>
        <h3>Product</h3>
        <ul>
          <li><button type="button" onclick={() => scrollTo('features')}>Features</button></li>
          <li><button type="button" onclick={() => scrollTo('pricing')}>Pricing</button></li>
          <li><a href="/auth/register">Get started</a></li>
        </ul>
      </div>

      <div>
        <h3>Resources</h3>
        <ul>
          <li><a href="/security">Security</a></li>
          <li><a href="https://github.com/gr8monk3ys/finance-owl">GitHub</a></li>
          <li><a href={publicRoutes.support}>Support</a></li>
        </ul>
      </div>

      <div>
        <h3>Legal</h3>
        <ul>
          <li><a href="/privacy">Privacy Policy</a></li>
          <li><a href="/terms">Terms of Service</a></li>
          <li><a href="/security">Security</a></li>
        </ul>
      </div>
    </div>

    <div class="footer-base">
      <p>{currentYear} <span translate="no">Finance Owl</span>. All rights reserved.</p>
      <div class="footer-icons">
        <a href={publicRoutes.support} aria-label="Support">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
          >
            <path
              stroke-linecap="round"
              stroke-linejoin="round"
              d="M21.75 7.5v9A2.25 2.25 0 0119.5 18.75h-15A2.25 2.25 0 012.25 16.5v-9m19.5 0A2.25 2.25 0 0019.5 5.25h-15A2.25 2.25 0 002.25 7.5m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 9.659A2.25 2.25 0 012.25 7.743V7.5"
            />
          </svg>
        </a>
        <a href="https://github.com/gr8monk3ys/finance-owl" aria-label="GitHub">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
            <path
              d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
            />
          </svg>
        </a>
      </div>
    </div>
  </footer>
</div>

<style>
  /* ── Frame ─────────────────────────────────────────────────────── */
  .night {
    min-height: 100vh;
    background: var(--fo-night);
    color: var(--fo-moon);
    font-family: var(--fo-font-text);
    font-size: 1.0625rem;
    line-height: 1.6;
  }

  h1,
  h2,
  h3 {
    font-family: var(--fo-font-display);
    color: var(--fo-moon);
    letter-spacing: 0.005em;
  }

  .skip-link {
    position: absolute;
    left: 1rem;
    top: -4rem;
    z-index: 60;
    padding: 0.5rem 1rem;
    border-radius: 6px;
    background: var(--fo-owl);
    color: var(--fo-night);
    font-weight: 600;
  }
  .skip-link:focus {
    top: 1rem;
  }

  /* Every interactive element on the page shares one focus ring. */
  .night :is(a, button):focus-visible {
    outline: 2px solid var(--fo-owl);
    outline-offset: 3px;
    border-radius: 4px;
  }

  /* ── Header ────────────────────────────────────────────────────── */
  .masthead {
    position: sticky;
    top: 0;
    z-index: 50;
    background: var(--fo-night);
    border-bottom: 1px solid var(--fo-night-rule);
  }

  .masthead-row {
    display: flex;
    align-items: center;
    gap: 2rem;
    max-width: 76rem;
    height: 4rem;
    margin: 0 auto;
    padding: 0 1.25rem;
  }

  .wordmark {
    display: inline-flex;
    align-items: center;
    gap: 0.55rem;
    color: var(--fo-moon);
    font-family: var(--fo-font-display);
    font-size: 1.6rem;
    font-weight: 800;
    letter-spacing: 0.01em;
    line-height: 1;
  }
  .owl-mark {
    width: 2rem;
    height: 2rem;
    flex: none;
  }

  .nav-links {
    display: none;
    gap: 0.25rem;
    margin-right: auto;
  }
  .nav-actions {
    display: none;
    align-items: center;
    gap: 1rem;
    margin-left: auto;
  }
  .nav-link {
    padding: 0.35rem 0.6rem;
    color: var(--fo-dusk);
    font-size: 0.9375rem;
  }
  .nav-link:hover {
    color: var(--fo-moon);
  }

  .menu-toggle {
    margin-left: auto;
    padding: 0.5rem;
    color: var(--fo-dusk);
  }
  .menu-toggle svg {
    width: 1.5rem;
    height: 1.5rem;
  }

  .mobile-nav {
    display: grid;
    gap: 0.25rem;
    padding: 0.5rem 1.25rem 1.25rem;
    border-top: 1px solid var(--fo-night-rule);
  }
  .mobile-link {
    padding: 0.7rem 0;
    color: var(--fo-moon);
    text-align: left;
  }
  .mobile-nav .btn {
    margin-top: 0.5rem;
  }

  @media (min-width: 48rem) {
    .nav-links,
    .nav-actions {
      display: flex;
    }
    .menu-toggle,
    .mobile-nav {
      display: none;
    }
  }

  /* ── Buttons: squared-off, never pills ─────────────────────────── */
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    padding: 0.8rem 1.4rem;
    border-radius: 6px;
    font-weight: 600;
    font-size: 1rem;
    line-height: 1.2;
    transition:
      background-color var(--fo-transition-fast),
      color var(--fo-transition-fast);
  }
  .btn-small {
    padding: 0.5rem 0.9rem;
    font-size: 0.9375rem;
  }
  .btn-owl {
    background: var(--fo-owl);
    color: var(--fo-night);
  }
  .btn-owl:hover {
    background: var(--fo-owl-bright);
  }
  .btn-line {
    border: 1px solid var(--fo-night-rule);
    color: var(--fo-moon);
  }
  .btn-line:hover {
    border-color: var(--fo-dusk);
  }
  .btn-quiet {
    color: var(--fo-moon);
    text-decoration: underline;
    text-decoration-color: var(--fo-night-rule);
    text-underline-offset: 0.3em;
  }
  .btn-quiet:hover {
    text-decoration-color: var(--fo-owl);
  }

  /* ── Hero ──────────────────────────────────────────────────────── */
  .hero {
    display: grid;
    gap: 3rem;
    max-width: 76rem;
    margin: 0 auto;
    padding: 3.5rem 1.25rem 5rem;
  }

  h1 {
    max-width: 14ch;
    font-size: clamp(3.25rem, 10vw, 5.5rem);
    font-weight: 800;
    line-height: 0.92;
  }

  .lede {
    max-width: 34rem;
    margin-top: 1.75rem;
    color: var(--fo-dusk);
    font-size: 1.1875rem;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 1rem 1.5rem;
    margin-top: 2.25rem;
  }

  .fine {
    max-width: 30rem;
    margin-top: 1.75rem;
    color: var(--fo-dusk);
    font-size: 0.875rem;
  }

  @media (min-width: 64rem) {
    .hero {
      grid-template-columns: minmax(0, 1.05fr) minmax(0, 1fr);
      align-items: start;
      gap: 4rem;
      padding-top: 5.5rem;
      padding-bottom: 7rem;
    }
  }

  /* ── The night ledger: the page's one bold element ─────────────── */
  .ledger {
    padding: 1.25rem;
    border: 1px solid var(--fo-night-rule);
    border-radius: 10px;
    background: var(--fo-night-raised);
  }

  .ledger-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 1rem;
  }
  .ledger-head h2 {
    font-size: 1.5rem;
    font-weight: 700;
  }
  .ledger-total {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .strip {
    display: grid;
    grid-template-columns: repeat(14, minmax(0, 1fr));
    gap: 3px;
    margin-top: 1rem;
  }
  .day {
    display: grid;
    justify-items: center;
    gap: 0.2rem;
    padding: 0.35rem 0 0.4rem;
    border-radius: 4px;
    font-variant-numeric: tabular-nums;
  }
  .day.today {
    box-shadow: inset 0 0 0 1px var(--fo-dusk);
  }
  .well {
    display: flex;
    align-items: flex-end;
    width: 100%;
    height: 4.5rem;
    padding: 0 22%;
  }
  .bar {
    width: 100%;
    height: var(--h);
    border-radius: 2px 2px 0 0;
    background: color-mix(in srgb, var(--fo-moon) 45%, transparent);
    transform-origin: bottom;
    /* The page's single orchestrated motion: the next two weeks rise in,
       day by day, once. Global reduced-motion rules flatten it. */
    animation: rise 700ms cubic-bezier(0.2, 0.7, 0.2, 1) backwards;
    animation-delay: calc(var(--i) * 45ms + 150ms);
  }
  .day.soon .bar {
    background: var(--fo-owl);
  }
  .weekday {
    color: var(--fo-dusk);
    font-size: 0.6875rem;
    line-height: 1;
  }
  .date {
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1;
  }

  @keyframes rise {
    from {
      transform: scaleY(0);
    }
  }
  /* The global rule shortens durations but not delays; drop the motion outright. */
  @media (prefers-reduced-motion: reduce) {
    .bar {
      animation: none;
    }
  }

  .strip-key {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    margin-top: 0.75rem;
    color: var(--fo-dusk);
    font-size: 0.8125rem;
  }
  .strip-key::before {
    content: '';
    width: 0.75rem;
    height: 0.75rem;
    border-radius: 2px;
    background: var(--fo-owl);
  }

  /* The widget renders in the app's own type, as it does on the dashboard. */
  .widget-slot {
    margin-top: 1.25rem;
    font-family: var(--fo-font-sans);
    font-size: 1rem;
    line-height: 1.5;
  }

  figcaption {
    margin-top: 1rem;
    color: var(--fo-dusk);
    font-size: 0.8125rem;
    line-height: 1.5;
  }

  @media (min-width: 40rem) {
    .ledger {
      padding: 1.75rem;
    }
    .strip {
      gap: 4px;
    }
    .date {
      font-size: 0.8125rem;
    }
  }

  /* ── Sections ──────────────────────────────────────────────────── */
  /* Jumps from the nav land below the 4rem sticky header, not under it. */
  .night section[id] {
    scroll-margin-top: 5rem;
  }
  .section {
    max-width: 76rem;
    margin: 0 auto;
    padding: 5rem 1.25rem;
  }
  /* Raised sections run edge to edge; their content keeps the column. */
  .section-raised {
    max-width: none;
    background: var(--fo-night-raised);
    border-block: 1px solid var(--fo-night-rule);
  }
  .section-raised > * {
    max-width: 73.5rem;
    margin-inline: auto;
  }

  .section-head > * {
    max-width: 40rem;
  }
  .section-head h2 {
    font-size: clamp(2.25rem, 6vw, 3.5rem);
    font-weight: 800;
    line-height: 1;
  }
  .section-head p {
    margin-top: 1rem;
    color: var(--fo-dusk);
  }

  .demo-video {
    display: block;
    width: 100%;
    margin-top: 3rem;
    aspect-ratio: 16 / 9;
    border: 1px solid var(--fo-night-rule);
    border-radius: 10px;
    background: var(--fo-night-deep);
  }

  /* Features: a two-column list, name over description */
  .feature-list {
    display: grid;
    gap: 0 3rem;
    margin-top: 3rem;
  }
  .feature {
    padding: 1.4rem 0;
    border-top: 1px solid var(--fo-night-rule);
  }
  .feature dt {
    font-family: var(--fo-font-display);
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.1;
  }
  .feature dd {
    max-width: 34rem;
    margin-top: 0.4rem;
    color: var(--fo-dusk);
  }
  @media (min-width: 48rem) {
    .feature-list {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  /* Steps */
  .steps {
    display: grid;
    gap: 2.5rem;
    margin-top: 3rem;
  }
  .step-number {
    display: block;
    color: var(--fo-owl);
    font-family: var(--fo-font-display);
    font-size: 4rem;
    font-weight: 800;
    line-height: 0.9;
  }
  .step h3 {
    margin-top: 0.75rem;
    font-size: 1.625rem;
    font-weight: 700;
    line-height: 1.1;
  }
  .step p {
    max-width: 22rem;
    margin-top: 0.5rem;
    color: var(--fo-dusk);
  }
  @media (min-width: 56rem) {
    .steps {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 3rem;
    }
  }

  /* Reasons */
  .reasons {
    display: grid;
    gap: 2rem;
    margin-top: 3rem;
  }
  .reason {
    padding-left: 1rem;
    border-left: 2px solid var(--fo-night-rule);
  }
  .reason h3 {
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.1;
  }
  .reason p {
    margin-top: 0.5rem;
    color: var(--fo-dusk);
  }
  @media (min-width: 56rem) {
    .reasons {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 3rem;
    }
  }

  /* Pricing */
  .plans {
    display: grid;
    gap: 1.25rem;
    margin-top: 3rem;
  }
  .plan {
    display: flex;
    flex-direction: column;
    padding: 1.75rem;
    border: 1px solid var(--fo-night-rule);
    border-radius: 10px;
    background: var(--fo-night);
  }
  .plan-featured {
    border-color: var(--fo-owl);
    border-top-width: 4px;
  }
  .plan-flag {
    margin-bottom: 0.5rem;
    color: var(--fo-owl);
    font-size: 0.875rem;
    font-weight: 600;
  }
  .plan h3 {
    font-size: 2rem;
    font-weight: 800;
    line-height: 1;
  }
  .plan-for {
    margin-top: 0.4rem;
    color: var(--fo-dusk);
    font-size: 0.9375rem;
  }
  .price {
    margin-top: 1.5rem;
    color: var(--fo-dusk);
    font-variant-numeric: tabular-nums;
  }
  .price span {
    color: var(--fo-moon);
    font-size: 2.5rem;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .plan-features {
    display: grid;
    gap: 0.6rem;
    margin: 1.5rem 0 2rem;
    font-size: 0.9375rem;
  }
  .plan-features li {
    padding-left: 1.1rem;
    position: relative;
  }
  .plan-features li::before {
    content: '';
    position: absolute;
    left: 0;
    top: 0.62em;
    width: 0.45rem;
    height: 0.45rem;
    border-radius: 50%;
    background: var(--fo-dusk);
  }
  .plan .btn {
    margin-top: auto;
  }
  @media (min-width: 64rem) {
    .plans {
      grid-template-columns: repeat(3, minmax(0, 1fr));
      align-items: stretch;
    }
  }

  /* Closing */
  .closing {
    max-width: 76rem;
    margin: 0 auto;
    padding: 6rem 1.25rem;
  }
  .closing h2 {
    max-width: 14ch;
    font-size: clamp(2.75rem, 8vw, 4.75rem);
    font-weight: 800;
    line-height: 0.95;
  }
  .closing > p:not(.fine) {
    max-width: 32rem;
    margin: 1.25rem 0 2rem;
    color: var(--fo-dusk);
  }
  .closing .fine {
    margin-top: 1.25rem;
  }

  /* ── Footer ────────────────────────────────────────────────────── */
  .footer {
    padding: 3.5rem 1.25rem 2.5rem;
    background: var(--fo-night-deep);
    border-top: 1px solid var(--fo-night-rule);
    font-size: 0.9375rem;
  }
  .footer-grid {
    display: grid;
    gap: 2.5rem;
    max-width: 73.5rem;
    margin: 0 auto;
  }
  .footer-brand p {
    max-width: 18rem;
    margin-top: 0.75rem;
    color: var(--fo-dusk);
  }
  .footer h3 {
    font-family: var(--fo-font-text);
    font-size: 0.9375rem;
    font-weight: 600;
  }
  .footer ul {
    display: grid;
    gap: 0.6rem;
    margin-top: 0.9rem;
  }
  .footer ul :is(a, button) {
    color: var(--fo-dusk);
  }
  .footer ul :is(a, button):hover {
    color: var(--fo-moon);
  }
  .footer-base {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 1rem;
    max-width: 73.5rem;
    margin: 3rem auto 0;
    padding-top: 1.5rem;
    border-top: 1px solid var(--fo-night-rule);
    color: var(--fo-dusk);
    font-size: 0.875rem;
  }
  .footer-icons {
    display: flex;
    gap: 1rem;
  }
  .footer-icons a {
    color: var(--fo-dusk);
  }
  .footer-icons a:hover {
    color: var(--fo-moon);
  }
  .footer-icons svg {
    width: 1.25rem;
    height: 1.25rem;
  }
  @media (min-width: 40rem) {
    .footer-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }
  @media (min-width: 64rem) {
    .footer-grid {
      grid-template-columns: 1.5fr repeat(3, minmax(0, 1fr));
    }
  }
</style>
