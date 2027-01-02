type Topic = { title: string; url: string; section?: string };
type Result = { url: string; meta: { title: string }; sub_results: Topic[] };

type Index = {
  search(
    term: string,
    options: { filters: { area: string } },
  ): Promise<{
    results: { data(): Promise<Result> }[];
  }>;
};

const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function bindSearch(dialog: HTMLDialogElement) {
  const input = dialog.querySelector("input");
  const results = dialog.querySelector("nav");
  const status = dialog.querySelector("p");
  const area = dialog.dataset.area;
  if (!input || !results || !status || !area) return;
  const topics: Topic[] = Array.from(results.querySelectorAll("a"), (link) => ({
    title: link.textContent ?? "",
    url: link.pathname,
  }));
  let revision = 0;
  let pending = Promise.resolve();

  const show = (items: Topic[]) => {
    status.classList.toggle("sr-only", items.length > 0);
    status.textContent = items.length
      ? `Počet nalezených návodů: ${items.length}`
      : "Nic jsme nenašli. Zkuste jiné slovo.";
    results.replaceChildren(
      ...items.map(({ title, url, section }) => {
        const link = document.createElement("a");
        link.href = url;
        link.textContent = title;
        if (section) {
          const detail = document.createElement("small");
          detail.textContent = section;
          link.append(detail);
        }
        return link;
      }),
    );
  };

  const search = async () => {
    const term = input.value.trim();
    const current = ++revision;
    const matches = topics.filter(({ title }) => fold(title).includes(fold(term)));
    if (!term || import.meta.env.DEV) return show(matches);
    results.replaceChildren();
    status.classList.remove("sr-only");
    status.textContent = "Hledáme…";
    try {
      const path = "/pagefind/pagefind.js";
      const index: Index = await import(/* @vite-ignore */ path);
      const { results: hits } = await index.search(term, { filters: { area } });
      if (current !== revision) return;
      const pages = await Promise.all(hits.slice(0, 10).map((hit) => hit.data()));
      if (current !== revision) return;
      const items = pages.map(({ url, meta, sub_results }) => {
        const part = sub_results.find(
          (item) =>
            item.url.includes("#") &&
            item.title !== meta.title &&
            fold(item.title).includes(fold(term)),
        );
        return {
          title: meta.title,
          url: part?.url ?? url,
          section: part?.title,
        };
      });
      const ordered = new Map(items.map((item) => [item.url.split("#")[0], item]));
      const direct = matches.map((topic) => ordered.get(topic.url) ?? topic);
      for (const match of matches) ordered.delete(match.url);
      show([...direct, ...ordered.values()]);
    } catch {
      if (current !== revision) return;
      show(matches);
      status.classList.remove("sr-only");
      status.textContent = "Hledání v textu je nedostupné. Prohledáváme názvy návodů.";
    }
  };

  const open = () => {
    dialog.showModal();
    input.focus();
    input.select();
  };

  document.querySelectorAll(".help-trigger").forEach((trigger) => {
    trigger.addEventListener("click", open);
    const key = trigger.querySelector("kbd");
    if (key && /Mac|iPhone|iPad/.test(navigator.platform)) key.textContent = "⌘ K";
  });
  input.addEventListener("input", () => {
    pending = search();
  });
  results.addEventListener("click", (event) => {
    if (event.target instanceof Element && event.target.closest("a")) dialog.close();
  });
  document.addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (dialog.open) dialog.close();
      else open();
    }
  });
  dialog.addEventListener("keydown", async (event) => {
    if (event.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      dialog.close();
      return;
    }
    if (event.key === "Enter" && event.target === input) {
      event.preventDefault();
      const current = revision;
      await pending;
      if (current === revision && dialog.open && document.activeElement === input) {
        results.querySelector("a")?.click();
      }
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const links = Array.from(results.querySelectorAll("a"));
    const active = document.activeElement;
    const index = active instanceof HTMLAnchorElement ? links.indexOf(active) : -1;
    const next = index + (event.key === "ArrowDown" ? 1 : -1);
    (links[next] ?? input).focus();
  });
}
