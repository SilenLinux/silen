'use strict';
for (const button of document.querySelectorAll('[data-copy]')) {
    button.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(button.dataset.copy);
            button.textContent = '[ copied ]';
        } catch {
            button.textContent = '[ select text to copy ]';
        }
        setTimeout(() => button.textContent = '[ copy ]', 1800);
    });
}
