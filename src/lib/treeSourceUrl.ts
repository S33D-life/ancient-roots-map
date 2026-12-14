// Keep legacy non-web and private URLs out of links. The database is authoritative for writes.
export function safeTreeSourceUrl(value: string | null | undefined): string | null {
  if (!value || value.length > 2000 || /[\s\\\p{Cc}]/u.test(value)) return null;
  const authority = value.match(/^https?:\/\/([a-z0-9.-]+)(?::[0-9]{1,5})?(?:[/?#]|$)/i)?.[1]?.toLowerCase();
  if (!authority || authority.length > 253
    || !/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(authority)
    || /\.(localhost|local|internal|test|invalid|example|onion|home|lan|arpa)$/.test(authority)) return null;

  try {
    const parsed = new URL(value);
    if (parsed.port === "0") return null;
    const hasPrivateParameter = parsed.search.slice(1).split("&").some(part => {
      const key = part.split("=", 1)[0];
      return /[%+;]/.test(key) || /^(access[_-]?token|auth|authorization|token|signature|sig|key|api[_-]?key|credential|password|secret|code|session[_-]?id|jwt|awsaccesskeyid|googleaccessid|x-amz-.*|x-goog-.*|x-ms-.*)$/i.test(key);
    });
    const hasPrivateFragment = /(^|[?&])((access[_-]?token|token|signature|sig|password|secret|authorization|code|session[_-]?id|jwt)|[^=&?]*%[^=&?]*)=/i.test(parsed.hash.slice(1));
    return hasPrivateParameter || hasPrivateFragment ? null : value;
  } catch {
    return null;
  }
}
