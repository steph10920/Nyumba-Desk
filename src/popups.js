// One designed pop-up for dropdowns, confirmations and messages, replacing the plain Android ones
const el = (tag, className, text) => Object.assign(document.createElement(tag), { className, textContent: text ?? "" });

export const closePopups = () => document.querySelectorAll("dialog.popup").forEach((p) => p.dispatchEvent(new Event("cancel")));

function open(title, build, cancelled = null) {
  return new Promise((resolve) => {
    const box = el("dialog", "popup");
    const done = (value) => { box.close(); box.remove(); resolve(value); };
    box.addEventListener("cancel", (e) => { e.preventDefault(); done(cancelled); });
    box.addEventListener("click", (e) => e.target === box && done(cancelled)); // tap outside
    const body = el("div", "popup-body");
    body.append(el("h3", "", title));
    build(body, done);
    box.append(body);
    document.body.append(box);
    box.showModal();
  });
}

// Yes/no question, or with `value` a box to type in (resolves to the text, or null)
export function ask(message, { title = "Please confirm", ok = "Continue", value, danger, secret } = {}) {
  const typing = value !== undefined;
  return open(title, (body, done) => {
    const input = el("input", "");
    Object.assign(input, { value: value ?? "", ...(secret ? { type: "password", autocomplete: "current-password" } : { inputMode: "decimal" }) });
    const no = el("button", "popup-no", "Cancel"), yes = el("button", danger ? "popup-yes danger" : "popup-yes", ok);
    no.onclick = () => done(typing ? null : false);
    yes.onclick = () => done(typing ? input.value : true);
    const row = el("div", "popup-row");
    row.append(no, yes);
    body.append(el("p", "", message), ...(typing ? [input] : []), row);
  }, typing ? null : false);
}

export function notify(message, title = "Notice") {
  return open(title, (body, done) => {
    const yes = el("button", "popup-yes", "OK");
    yes.onclick = () => done();
    body.append(el("p", "", message), yes);
  });
}

async function pickOption(select) {
  const label = select.getAttribute("aria-label") || select.closest("label")?.firstChild?.textContent?.trim() || "Choose";
  const index = await open(label, (body, done) => {
    const list = el("div", "popup-list");
    [...select.options].forEach((o, i) => {
      const item = el("button", i === select.selectedIndex ? "popup-item on" : "popup-item", o.text);
      item.type = "button";
      item.disabled = o.disabled;
      item.onclick = () => done(i);
      list.append(item);
    });
    if (select.options.length > 8) {
      const find = el("input", "");
      find.placeholder = "Search…";
      find.oninput = () => [...list.children].forEach((b) => { b.hidden = !b.textContent.toLowerCase().includes(find.value.toLowerCase()); });
      body.append(find);
    }
    body.append(list);
  });
  if (index === null || !select.isConnected) return;
  // Set the value the way a person would, so React notices the change
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, select.options[index].value);
  select.dispatchEvent(new Event("input", { bubbles: true }));
  select.dispatchEvent(new Event("change", { bubbles: true }));
}

document.addEventListener("mousedown", (e) => {
  const select = e.target.closest?.("select");
  if (!select || select.disabled || select.multiple) return;
  e.preventDefault();
  pickOption(select);
}, true);
