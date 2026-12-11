import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { articles } from "../V2/articles.js";
import { projectOrder, projects, siteSeo } from "../V2/site-data.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const baseHtml = await readFile(path.join(dist, "index.html"), "utf8");

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function setMeta(html, attribute, name, content) {
  const pattern = new RegExp(`<meta\\s+[^>]*${attribute}=["']${escapeRegex(name)}["'][^>]*>`, "i");
  return html.replace(pattern, `<meta ${attribute}="${name}" content="${escapeHtml(content)}" />`);
}

function setCanonical(html, url) {
  return html.replace(
    /<link\s+[^>]*rel=["']canonical["'][^>]*>/i,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
  );
}

function withSeo(html, { title, description, canonical, image, type = "website", structuredData }) {
  let output = html.replace(/<title>.*?<\/title>/is, `<title>${escapeHtml(title)}</title>`);
  output = setMeta(output, "name", "description", description);
  output = setMeta(output, "property", "og:type", type);
  output = setMeta(output, "property", "og:title", title);
  output = setMeta(output, "property", "og:description", description);
  output = setMeta(output, "property", "og:url", canonical);
  output = setMeta(output, "property", "og:image", image);
  output = setMeta(output, "name", "twitter:title", title);
  output = setMeta(output, "name", "twitter:description", description);
  output = setMeta(output, "name", "twitter:image", image);
  output = setCanonical(output, canonical);

  if (structuredData) {
    const json = JSON.stringify(structuredData).replaceAll("<", "\\u003c");
    output = output.replace("</head>", `    <script type="application/ld+json">${json}</script>\n  </head>`);
  }

  return output;
}

function articleMarkup(article) {
  const sections = article.sections
    .map(
      (section) => `
        <section class="article-page-section">
          <div>
            <h2>${escapeHtml(section.heading)}</h2>
            ${section.paragraphs.map((paragraph) => `<p>${escapeHtml(paragraph)}</p>`).join("\n            ")}
          </div>
        </section>`,
    )
    .join("");

  return `<article class="article-page-content" data-article-content>
      <header class="article-page-hero">
        <h1>${escapeHtml(article.title)}</h1>
        <p class="article-page-summary">${escapeHtml(article.summary)}</p>
      </header>
      <figure class="article-page-cover">
        <img src="${escapeHtml(article.cover)}" alt="Portada de ${escapeHtml(article.title)}" width="1600" height="900" />
      </figure>
      <div class="article-page-body">${sections}
      </div>
    </article>`;
}

function articlesIndexMarkup() {
  return articles
    .map(
      (article) => `<a class="article-entry is-revealed" href="/articulos/${article.slug}/" aria-label="Leer ${escapeHtml(article.title)}">
          <span class="article-number">${article.number}</span>
          <span class="article-copy">
            <span class="article-title">${escapeHtml(article.title)}</span>
            <span class="article-summary">${escapeHtml(article.summary)}</span>
          </span>
        </a>`,
    )
    .join("\n        ");
}

function openArticleInHtml(html, article) {
  return html
    .replace("<body>", '<body class="modal-open article-open">')
    .replace(
      '<aside class="article-page" aria-hidden="true" data-article-page>',
      '<aside class="article-page is-open" aria-hidden="false" data-article-page>',
    )
    .replace('<article class="article-page-content" data-article-content></article>', articleMarkup(article));
}

function openArticlesInHtml(html) {
  return html
    .replace("<body>", '<body class="modal-open articles-open">')
    .replace(
      '<aside class="articles-page" aria-hidden="true" data-articles-page>',
      '<aside class="articles-page is-open" aria-hidden="false" data-articles-page>',
    )
    .replace('<div class="articles-list" data-articles-list></div>', `<div class="articles-list" data-articles-list>\n        ${articlesIndexMarkup()}\n        </div>`);
}

async function writeRoute(route, html) {
  const directory = path.join(dist, route);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "index.html"), html);
}

for (const projectId of projectOrder) {
  const project = projects[projectId];
  const canonical = `${siteSeo.origin}/casos/${projectId}/`;
  const image = new URL(project.cover, siteSeo.origin).href;
  const html = withSeo(baseHtml, {
    title: project.seoTitle,
    description: project.seoDescription,
    canonical,
    image,
    type: "article",
    structuredData: {
      "@context": "https://schema.org",
      "@type": "CreativeWork",
      name: project.title,
      headline: project.seoTitle,
      description: project.seoDescription,
      url: canonical,
      image,
      creator: { "@type": "Organization", name: "The Prio Form", url: `${siteSeo.origin}/` },
      about: project.services,
      dateModified: project.updated,
      inLanguage: "es-AR",
    },
  });
  await writeRoute(path.join("casos", projectId), html);
}

const articlesCanonical = `${siteSeo.origin}/articulos/`;
const articlesHtml = openArticlesInHtml(
  withSeo(baseHtml, {
    title: "Artículos sobre branding y estrategia | The Prio Form",
    description: "Ideas sobre estrategia, identidad y sistemas de marca escritas por The Prio Form.",
    canonical: articlesCanonical,
    image: new URL(siteSeo.image, siteSeo.origin).href,
    structuredData: {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Artículos de The Prio Form",
      description: "Ideas sobre estrategia, identidad y sistemas de marca escritas por The Prio Form.",
      url: articlesCanonical,
      inLanguage: "es-AR",
    },
  }),
);
await writeRoute("articulos", articlesHtml);

for (const article of articles) {
  const canonical = `${siteSeo.origin}/articulos/${article.slug}/`;
  const image = new URL(article.cover, siteSeo.origin).href;
  const html = openArticleInHtml(
    withSeo(baseHtml, {
      title: `${article.title} | The Prio Form`,
      description: article.summary,
      canonical,
      image,
      type: "article",
      structuredData: {
        "@context": "https://schema.org",
        "@type": "Article",
        headline: article.title,
        description: article.summary,
        image,
        datePublished: article.published,
        dateModified: article.published,
        mainEntityOfPage: canonical,
        author: { "@type": "Organization", name: "The Prio Form", url: `${siteSeo.origin}/` },
        publisher: {
          "@type": "Organization",
          name: "The Prio Form",
          url: `${siteSeo.origin}/`,
          logo: { "@type": "ImageObject", url: `${siteSeo.origin}/icon-512.png` },
        },
        inLanguage: "es-AR",
      },
    }),
    article,
  );
  await writeRoute(path.join("articulos", article.slug), html);
}

const sitemapEntries = [
  { url: `${siteSeo.origin}/`, lastmod: "2026-12-11", priority: "1.0" },
  ...projectOrder.map((projectId) => ({
    url: `${siteSeo.origin}/casos/${projectId}/`,
    lastmod: projects[projectId].updated,
    priority: "0.8",
  })),
  { url: articlesCanonical, lastmod: "2026-12-11", priority: "0.8" },
  ...articles.map((article) => ({
    url: `${siteSeo.origin}/articulos/${article.slug}/`,
    lastmod: article.published,
    priority: "0.7",
  })),
];

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries
  .map(
    ({ url, lastmod, priority }) => `  <url>
    <loc>${escapeHtml(url)}</loc>
    <lastmod>${lastmod}</lastmod>
    <priority>${priority}</priority>
  </url>`,
  )
  .join("\n")}
</urlset>
`;

await writeFile(path.join(dist, "sitemap.xml"), sitemap);
