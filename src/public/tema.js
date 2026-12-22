(function () {
  try {
    var tema = localStorage.getItem('aideblog-tema');
    if (tema === 'claro') document.documentElement.dataset.tema = 'claro';
  } catch (e) {
    // armazenamento local indisponível
  }
})();
