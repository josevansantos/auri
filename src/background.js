// Abre a página da extensão, ou volta para ela se já estiver aberta: duas abas disputariam o cabo.
// É uma aba, não um popup, porque o seletor de dispositivos do Chrome fecharia o popup.
const PAGE = 'index.html';

chrome.action.onClicked.addListener(async () => {
  const [open] = await chrome.runtime.getContexts({
    contextTypes: ['TAB'],
    documentUrls: [chrome.runtime.getURL(PAGE)],
  });
  if (!open) return void (await chrome.tabs.create({ url: PAGE }));
  await chrome.tabs.update(open.tabId, { active: true });
  await chrome.windows.update(open.windowId, { focused: true });
});
