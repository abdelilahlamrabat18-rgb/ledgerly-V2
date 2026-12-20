import { useEffect } from 'react';

interface HeadProps {
  title: string;
  description: string;
  jsonLd?: Record<string, unknown>;
}

export function Head({ title, description, jsonLd }: HeadProps) {
  useEffect(() => {
    document.title = title;

    const setMeta = (name: string, value: string, attr = 'name') => {
      let el = document.querySelector(`meta[${attr}="${name}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, name);
        document.head.appendChild(el);
      }
      el.setAttribute('content', value);
    };

    setMeta('description', description);
    setMeta('og:title', title, 'property');
    setMeta('og:description', description, 'property');
    setMeta('twitter:title', title, 'name');
    setMeta('twitter:description', description, 'name');
  }, [title, description]);

  useEffect(() => {
    const existing = document.querySelector('script[type="application/ld+json"][data-ledgerly-seo]');
    if (existing) existing.remove();
    if (!jsonLd) return;
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-ledgerly-seo', 'true');
    script.textContent = JSON.stringify(jsonLd);
    document.head.appendChild(script);
    return () => {
      script.remove();
    };
  }, [jsonLd]);

  return null;
}
