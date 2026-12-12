import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import Page from './+page.svelte';

describe('public home page', () => {
  const { body } = render(Page);

  it('shows the demo video right under the hero', () => {
    const video = body.match(/<video[^>]*>/)?.[0] ?? '';
    expect(video).toContain('src="/videos/finance-owl-demo.mp4"');
    expect(video).toContain('aria-label="Finance Owl demo video"');
    expect(body.indexOf('<video')).toBeLessThan(body.indexOf('id="features"'));
  });

  it('lets the visitor start the video, without autoplay or a full download', () => {
    const video = body.match(/<video[^>]*>/)?.[0] ?? '';
    expect(video).toMatch(/\bcontrols\b/);
    expect(video).toMatch(/\bplaysinline\b/i);
    expect(video).toContain('preload="metadata"');
    expect(video).not.toMatch(/\bautoplay\b/);
  });
});
