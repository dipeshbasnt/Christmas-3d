// Link previews (the picture, title and line of text that WhatsApp, iMessage, Facebook,
// Slack and others show before a link is opened).
//
// The pages carry a generic preview between <!--og:start--> and <!--og:end-->.
// On Netlify and Vercel a small edge function calls injectMeta() so each shared link
// gets its own preview, for example "Sarah, Anna sent you a Christmas card".
//
// Plain JavaScript with no Node or Deno APIs, so the same file runs on Netlify Edge
// Functions (Deno), Vercel Routing Middleware (Edge runtime) and the local dev server (Node).

export const STYLES = {
  home: {
    image: '/assets/og/og-home.jpg',
    title: 'Send a Christmas card that opens like a real one',
    description: 'Choose a gift box, a sealed envelope, a snow globe, a Christmas tree or grand doors. Write a few words and share the link.'
  },
  gift: {
    image: '/assets/og/og-gift.jpg',
    title: 'You have a Christmas card',
    description: 'A gift is waiting for you. Tap to untie the ribbon and open it.'
  },
  envelope: {
    image: '/assets/og/og-envelope.jpg',
    title: 'You have a Christmas card',
    description: 'A sealed envelope is waiting for you. Tap to break the seal.'
  },
  globe: {
    image: '/assets/og/og-globe.jpg',
    title: 'You have a Christmas card',
    description: 'A snow globe is waiting for you. Tap to shake it open.'
  },
  tree: {
    image: '/assets/og/og-tree.jpg',
    title: 'You have a Christmas card',
    description: 'A Christmas tree is waiting for you. Tap the glowing ornament to open it.'
  },
  doors: {
    image: '/assets/og/og-doors.jpg',
    title: 'You have a Christmas card',
    description: 'The doors are about to open. Tap to step inside and see your card.'
  }
};

// Which style a request is for, from its path ("/gift", "/gift.html", "/", ...).
export function styleForPath(pathname) {
  const name = (pathname || '/').replace(/\/+$/, '').replace(/\.html$/, '').split('/').pop();
  if (name === 'gift' || name === 'envelope' || name === 'globe' || name === 'tree' || name === 'doors') return name;
  if (name === '' || name === 'index') return 'home';
  return null;
}

// Names arrive in the link, so keep them short and plain before they go into a preview.
function clean(value, max) {
  return String(value || '')
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Builds the preview for one link. Returns null for pages without a preview.
export function buildMeta(url) {
  const u = typeof url === 'string' ? new URL(url) : url;
  const style = styleForPath(u.pathname);
  if (!style) return null;
  const base = STYLES[style];
  const meta = {
    style,
    title: base.title,
    description: base.description,
    image: u.origin + base.image,
    url: u.href
  };
  if (style === 'home') return meta;
  return personalise(meta, u.searchParams);
}

// The preview for a saved card at a short address (/c/k7x2mpq).
export function buildMetaForCard(origin, design, params, href) {
  const base = STYLES[design] || STYLES.gift;
  const meta = { style: design, title: base.title, description: base.description, image: origin + base.image, url: href };
  return personalise(meta, new URLSearchParams(params || ''));
}

function personalise(meta, p) {
  const to = clean(p.get('to'), 30);
  const from = clean(p.get('from'), 30);
  const invited = Boolean(p.get('date') || p.get('l1'));

  if (invited) {
    // Like an envelope: who it is for and from, never the event itself (that is the surprise inside).
    meta.title = to ? to + ", you're invited" : "You're invited";
    meta.description = (from ? 'From ' + from + '. ' : '') + 'Tap to open your invitation.';
  } else if (to && from) {
    meta.title = to + ', ' + from + ' sent you a Christmas card';
  } else if (to) {
    meta.title = to + ', you have a Christmas card';
  } else if (from) {
    meta.title = from + ' sent you a Christmas card';
  }
  return meta;
}

export function metaTags(meta) {
  const e = escapeHtml;
  return [
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Rato Panda Digitals">',
    '<meta property="og:title" content="' + e(meta.title) + '">',
    '<meta property="og:description" content="' + e(meta.description) + '">',
    '<meta property="og:image" content="' + e(meta.image) + '">',
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta property="og:image:alt" content="' + e(meta.style === 'home' ? 'A Christmas card maker' : 'A Christmas card waiting to be opened') + '">',
    '<meta property="og:url" content="' + e(meta.url) + '">',
    '<meta name="twitter:card" content="summary_large_image">',
    '<meta name="twitter:title" content="' + e(meta.title) + '">',
    '<meta name="twitter:description" content="' + e(meta.description) + '">',
    '<meta name="twitter:image" content="' + e(meta.image) + '">'
  ].join('\n');
}

// Swaps the generic preview block (and the <title>) for this link's own preview.
export function injectMeta(html, meta) {
  if (!meta) return html;
  const start = html.indexOf('<!--og:start-->');
  const end = html.indexOf('<!--og:end-->');
  if (start === -1 || end === -1 || end < start) return html;
  let out = html.slice(0, start) + '<!--og:start-->\n' + metaTags(meta) + '\n' + html.slice(end);
  if (meta.style !== 'home') {
    out = out.replace(/<title>[^<]*<\/title>/, '<title>' + escapeHtml(meta.title) + '</title>');
  }
  return out;
}
