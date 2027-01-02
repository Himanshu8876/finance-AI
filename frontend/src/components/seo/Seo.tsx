import { useEffect } from "react";

type SeoProps = {
  title: string;
  description: string;
  canonical?: string | null;
  robots?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogUrl?: string;
  ogType?: string;
  twitterCard?: string;
  twitterTitle?: string;
  twitterDescription?: string;
  twitterUrl?: string;
};

function setMeta(selector: string, attribute: string, value: string) {
  let element = document.querySelector<HTMLMetaElement>(selector);

  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, selector.match(/["']([^"']+)["']/)?.[1] ?? "");
    document.head.appendChild(element);
  }

  element.setAttribute("content", value);
}

function setCanonical(url: string | null | undefined) {
  const existing = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');

  if (url === null) {
    existing?.remove();
    return;
  }

  if (url) {
    if (existing) {
      existing.setAttribute("href", url);
    } else {
      const canonical = document.createElement("link");
      canonical.setAttribute("rel", "canonical");
      canonical.setAttribute("href", url);
      document.head.appendChild(canonical);
    }
  }
}

const Seo = ({
  title,
  description,
  canonical,
  robots = "index, follow",
  ogTitle = title,
  ogDescription = description,
  ogUrl,
  ogType = "website",
  twitterCard = "summary",
  twitterTitle = title,
  twitterDescription = description,
  twitterUrl,
}: SeoProps) => {
  useEffect(() => {
    document.title = title;
    setMeta('meta[name="description"]', "name", description);
    setMeta('meta[name="robots"]', "name", robots);
    setCanonical(canonical);

    setMeta('meta[property="og:title"]', "property", ogTitle);
    setMeta('meta[property="og:description"]', "property", ogDescription);
    setMeta('meta[property="og:type"]', "property", ogType);
    setMeta('meta[property="og:url"]', "property", ogUrl ?? canonical ?? window.location.href);
    setMeta('meta[name="twitter:card"]', "name", twitterCard);
    setMeta('meta[name="twitter:title"]', "name", twitterTitle);
    setMeta('meta[name="twitter:description"]', "name", twitterDescription);
    setMeta('meta[name="twitter:url"]', "name", twitterUrl ?? ogUrl ?? canonical ?? window.location.href);

    /*
     * This component updates the browser DOM after React mounts. It does not
     * add server-rendered metadata to the initial HTML. Crawlers that do not
     * execute JavaScript may only see the static metadata in index.html.
     */
  }, [
    canonical,
    description,
    ogDescription,
    ogTitle,
    ogType,
    ogUrl,
    robots,
    title,
    twitterCard,
    twitterDescription,
    twitterTitle,
    twitterUrl,
  ]);

  return null;
};

export default Seo;
