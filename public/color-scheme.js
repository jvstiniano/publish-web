(() => {
  const key = 'mypublish-color-scheme';
  let scheme = localStorage.getItem(key);
  if (scheme !== 'light' && scheme !== 'dark') {
    scheme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    localStorage.setItem(key, scheme);
  }
  document.documentElement.setAttribute('data-mantine-color-scheme', scheme);
})();
