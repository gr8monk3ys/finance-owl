<script lang="ts">
  import '../app.css';
  import { page } from '$app/state';
  import { publicSite } from '#lib/config/public.ts';
  import { canonicalOrigin } from '#lib/seo.ts';

  let { children } = $props();

  // Browser chrome should blend with what sits under it: the app's sticky
  // header (surface-800), the marketing page (gray-950), or the plain
  // surface-900 sheet of the auth, legal and error pages.
  const themeColor = $derived(
    page.route.id?.startsWith('/(app)') ? '#1e293b' : page.route.id === '/' ? '#030712' : '#0f172a',
  );

  // Public pages get one canonical URL on one host; the app, sign-in and onboarding stay out
  // of search results (robots.txt also disallows them).
  const origin = $derived(canonicalOrigin(publicSite.siteUrl, page.url));
  const isPrivate = $derived(
    page.status >= 400 ||
      !page.route.id ||
      /^\/(\(app\)|auth|onboarding)(\/|$)/.test(page.route.id),
  );
</script>

<svelte:head>
  <meta name="theme-color" content={themeColor} />
  {#if isPrivate}
    <meta name="robots" content="noindex" />
  {:else}
    <link rel="canonical" href={`${origin}${page.url.pathname}`} />
    <meta property="og:url" content={`${origin}${page.url.pathname}`} />
    <meta property="og:site_name" content="Finance Owl" />
    <meta property="og:type" content="website" />
    <meta property="og:image" content={`${origin}/og.png`} />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Finance Owl: take control of your money." />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:image" content={`${origin}/og.png`} />
  {/if}
</svelte:head>

{@render children()}
