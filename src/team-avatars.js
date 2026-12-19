// Show each member's live Discord avatar, looked up by user ID (japi.rest, no key). Cached 1h per browser.
const TTL = 36e5;
const load = async (id) => {
  const key = "avatar:" + id;
  try {
    const hit = JSON.parse(localStorage.getItem(key) || "null");
    if (hit && Date.now() - hit.t < TTL) return hit.url;
  } catch { /* ignore */ }
  const r = await fetch(`https://japi.rest/discord/v1/user/${id}`);
  const a = (await r.json())?.data?.avatar;
  if (!a) return null;
  const url = `https://cdn.discordapp.com/avatars/${id}/${a}.${a.startsWith("a_") ? "gif" : "png"}?size=256`;
  try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), url })); } catch { /* ignore */ }
  return url;
};

document.querySelectorAll(".member[data-discord-id]").forEach(async (m) => {
  try {
    const url = await load(m.dataset.discordId);
    if (!url) return;
    let img = m.querySelector(".member__shape img");
    if (!img) m.querySelector(".member__shape").append((img = Object.assign(document.createElement("img"), { alt: "" })));
    img.src = url;
  } catch { /* keep the bundled photo or initial */ }
});
