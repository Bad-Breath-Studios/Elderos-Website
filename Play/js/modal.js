// Coming soon modal
// Click handlers are attached here (not with onclick="" in the HTML) so the page works under CSP script-src 'self'.
function showComingSoon(e) {
    e.preventDefault();
    document.getElementById('modal').classList.add('active');
}
function closeModal() {
    document.getElementById('modal').classList.remove('active');
}
document.getElementById('downloadBtn').addEventListener('click', showComingSoon);
document.getElementById('modalClose').addEventListener('click', closeModal);
document.getElementById('modal').addEventListener('click', function(e) {
    if (e.target === this) closeModal();
});
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape') closeModal();
});
