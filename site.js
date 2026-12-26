'use strict';

for (const button of document.querySelectorAll('[data-copy]')) {
  const label = button.textContent;
  let reset;
  button.classList.add('ready');
  button.addEventListener('click', async () => {
    const source = button.parentElement.querySelector('code');
    try {
      await navigator.clipboard.writeText(source.textContent);
      button.textContent = '[ copied ]';
    } catch {
      const selection = window.getSelection();
      selection.selectAllChildren(source);
      button.textContent = '[ selected ]';
    }
    clearTimeout(reset);
    reset = setTimeout(() => { button.textContent = label; }, 1600);
  });
}

for (const desktop of document.querySelectorAll('.desktop')) {
  const update = () => {
    const chosen = desktop.querySelector('input:checked').value;
    for (const build of desktop.querySelectorAll('[data-variant]')) {
      build.hidden = build.dataset.variant !== chosen;
    }
  };
  desktop.addEventListener('change', update);
  window.addEventListener('pageshow', update);
  update();
}

const viewer = document.querySelector('dialog');
for (const link of document.querySelectorAll('.preview')) {
  link.addEventListener('click', event => {
    if (!viewer?.showModal || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    const image = viewer.querySelector('img');
    image.src = link.href;
    image.alt = link.querySelector('img').alt;
    viewer.querySelector('span').textContent = link.closest('section').querySelector('h2').textContent;
    viewer.showModal();
  });
}
viewer?.addEventListener('click', event => {
  if (event.target === viewer || event.target.tagName === 'IMG') viewer.close();
});
