export function ask(text, initial, notice = false) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "sdPrompt";
    dialog.innerHTML =
      '<form method="dialog"><img src="/mark.svg" width="36" alt=""><h2 id="promptTitle"></h2><p></p><input maxlength="120"><footer><button type="button">Cancel</button><button class="dark" value="yes">Confirm</button></footer></form>';
    dialog.setAttribute("aria-labelledby", "promptTitle");
    dialog.querySelector("h2").textContent = notice
      ? "Scoutdesk"
      : initial !== undefined
        ? "Rename conversation"
        : "Confirm action";
    dialog.querySelector("p").textContent = text;
    const input = dialog.querySelector("input");
    if (initial === undefined) input.remove();
    else {
      input.value = initial;
      input.required = true;
    }
    const cancel = dialog.querySelector("button");
    cancel.onclick = () => dialog.close();
    if (notice) {
      cancel.remove();
      dialog.querySelector("button").textContent = "OK";
    }
    dialog.onclose = () => {
      resolve(
        dialog.returnValue === "yes"
          ? initial === undefined
            ? true
            : input.value
          : null,
      );
      dialog.remove();
    };
    document.body.append(dialog);
    dialog.showModal();
    if (initial !== undefined) input.select();
  });
}
