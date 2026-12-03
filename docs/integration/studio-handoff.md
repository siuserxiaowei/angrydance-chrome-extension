# Angry Dance Studio URL Handoff Contract (`v1.2.0`)

This document defines the client-side URL handoff contract between:
- **`angrydance-chrome-extension` (`v1.2.0`)** (Chrome, Edge, Firefox, Brave, Arc)
- **GitHub Pages Interactive Trend Radar & Prompt Explorer (`docs/`)**
- **`angrydance.com` Web Studio** (Next.js App Router)

It ensures zero-host-permission privacy, zero redirect hops, safe image-reference hydration, and clean attribution analytics.

---

## 1. Canonical Entrypoints & Locale Mapping

The browser extension UI supports **6 locales** (`en`, `zh_CN`, `ja`, `ko`, `es`, `pt_BR`).  
The `angrydance.com` web application serves **4 canonical 200-status site locales** (`en`, `es`, `pt`, `zh`).

To prevent 301/308 redirect chains and preserve query/fragment handoff payloads, callers **MUST** map extension locales to canonical web prefixes before opening tabs:

| Extension Locale (`chrome.i18n` / Popup) | Canonical `angrydance.com` Prefix | Studio Home Example | Image-to-Video Studio Example |
| :--- | :--- | :--- | :--- |
| `en` | *(root)* `""` | `https://angrydance.com/` | `https://angrydance.com/tools/image-to-video` |
| `zh_CN` | `/zh` | `https://angrydance.com/zh` | `https://angrydance.com/zh/tools/image-to-video` |
| `es` | `/es` | `https://angrydance.com/es` | `https://angrydance.com/es/tools/image-to-video` |
| `pt_BR` | `/pt` | `https://angrydance.com/pt` | `https://angrydance.com/pt/tools/image-to-video` |
| `ja` | *(fallback to canonical EN)* `""` | `https://angrydance.com/` | `https://angrydance.com/tools/image-to-video` |
| `ko` | *(fallback to canonical EN)* `""` | `https://angrydance.com/` | `https://angrydance.com/tools/image-to-video` |

> **Rule:** Never emit redirecting locale paths on `angrydance.com`; always normalize unsupported web locales to the canonical English root (`""`).

---

## 2. Query Parameter & Fragment Schema

Query parameters **MUST** always precede any `#fragment` identifier (`origin + pathname + ?query + #fragment`).

### 2.1 Query Parameters

| Parameter | Type | Max Length | Purpose |
| :--- | :--- | ---: | :--- |
| `tool` | `string` (slug) | 64 | Optional workflow/effect hint when launching the root Studio (e.g., `angry-dance`, `dog-dance-ai`, `christmas-dance-ai`, `ai-hug-video`, `image-to-video`). |
| `prompt` | `string` (UTF-8, URL-encoded) | 800 | Pre-fills the custom motion prompt field inside `/tools/image-to-video` or Studio. |
| `utm_source` | `string` | 48 | Acquisition source (`chrome_extension`, `firefox_extension`, `github_pages`). |
| `utm_medium` | `string` | 48 | Surface trigger (`context_menu`, `popup_launcher`, `popup_helper`, `prompt_explorer`, `trend_table`, `hero`). |
| `utm_campaign` | `string` *(optional)* | 64 | Seasonal or release campaign (e.g., `dec_2026_seasonal`, `v1_2_0`). |
| `utm_content` | `string` *(optional)* | 64 | Specific effect/template slug (e.g., `jingle-bell-rock-dance`, `creer-cette`). |

### 2.2 Hash Fragment Handoff (`#image=` & `#studio`)

| Fragment | Preferred For | Behavior in `angrydance.com` Studio |
| :--- | :--- | :--- |
| `#image=<encodeURIComponent(httpsUrl)>` | Right-click context menu & popup image URL quick-launch | Keeps third-party image URLs **strictly client-side** (fragments are never sent in HTTP requests, server access logs, CDN logs, or `Referer` headers). Studio parses `#image=`, validates scheme/length, pre-loads the image into the upload card, and scrolls to the generator. |
| `#studio` | Prompt Explorer launches without an external image URL | Scrolls directly to the interactive Studio prompt composer after hydrating `?prompt=`. |

### 2.3 Legacy `?image=` Backward Compatibility

Early extension builds (`v1.1.0`) passed `?image=<encodeURIComponent(httpsUrl)>` as a query parameter.  
`angrydance.com` Studio **MUST** read image hints with the following precedence:

1. **Primary:** URL hash fragment `#image=<encoded_url>` (also supports `#studio&image=<encoded_url>` if combined).
2. **Legacy fallback:** Query parameter `?image=<encoded_url>`.

If both are present, `#image=` wins and both are scrubbed during privacy cleanup (Section 4).

---

## 3. Canonical Handoff Examples

### 3.1 Cascading Right-Click Context Menu (Image → Effect)
```text
https://angrydance.com/effects/christmas-dance-ai?tool=christmas-dance-ai&utm_source=chrome_extension&utm_medium=context_menu#image=https%3A%2F%2Fexample.com%2Fportrait.jpg
```

### 3.2 Extension Popup Quick Image Launch (Chinese Locale)
```text
https://angrydance.com/zh?tool=angry-dance&utm_source=chrome_extension&utm_medium=popup_helper#image=https%3A%2F%2Fexample.com%2Fdog.webp
```

### 3.3 GitHub Pages Interactive Prompt Explorer → Image-to-Video Studio
```text
https://angrydance.com/tools/image-to-video?prompt=Animate+this+single+portrait+into+a+joyful+Jingle+Bell+Rock+dance...&utm_source=github_pages&utm_medium=prompt_explorer#studio
```

---

## 4. Security Validation & Privacy Scrub (`history.replaceState`)

### 4.1 Caller-Side Validation (Extension & GitHub Pages)
Before constructing a handoff URL, callers **MUST**:
1. Parse `srcUrl` with `new URL(trimmed)`.
2. Allow **only** `https:` or `http:` protocols. Reject `javascript:`, `data:`, `blob:`, `file:`, and `chrome-extension:` URLs.
3. Enforce `trimmed.length <= 1800` characters for image URLs and `<= 800` characters for `prompt`.
4. Strip control characters (`[\u0000-\u001F\u007F]`) from `prompt`.
5. Fall back cleanly to the base workflow URL without `#image=` if validation fails.

### 4.2 Receiver-Side Hydration & Privacy Scrub (`angrydance.com`)
Immediately after Studio hydrates the incoming state into React state (on mount):
1. Re-validate `#image=` / `?image=` protocol (`http:` / `https:`) and length (`<= 1800`), and rely on server-side SSRF protections (blocking private/loopback/link-local IP ranges and non-image MIME types) when fetching remote image previews.
2. Scrub sensitive handoff parameters from the address bar via `window.history.replaceState` so third-party image URLs and custom prompts do not persist in browser history, screenshots, or outbound `Referer` headers:

```ts
// Reference receiver-side privacy scrub executed after Studio hydrates state
export function scrubStudioHandoffUrl(): void {
  const url = new URL(window.location.href);
  let mutated = false;

  // Remove legacy ?image= and transient ?prompt= after hydration
  for (const key of ['image', 'prompt']) {
    if (url.searchParams.has(key)) {
      url.searchParams.delete(key);
      mutated = true;
    }
  }

  // Strip #image=... fragment while preserving benign #studio anchor if present
  if (url.hash && url.hash.includes('image=')) {
    url.hash = '';
    mutated = true;
  }

  if (mutated) {
    window.history.replaceState(
      window.history.state,
      '',
      `${url.pathname}${url.search}${url.hash}`
    );
  }
}
```

---

## 5. Failure & Fallback Matrix

| Condition | Expected Studio Behavior |
| :--- | :--- |
| Image URL fails CORS / remote host returns 403 or hotlink block | Display a non-blocking banner prompting the user to save/drag-drop the photo directly into the Studio dropzone. Do not throw an unhandled error. |
| Image URL exceeds 1,800 chars or uses `data:` / `blob:` | Ignore `#image=` / `?image=` silently and open the selected effect/tool with an empty upload slot. |
| Unknown `?tool=` slug | Fall back to the default Studio effect selector without returning 404. |
| Oversized `?prompt=` (> 800 chars) | Truncate cleanly to 800 chars and populate the prompt textarea. |
