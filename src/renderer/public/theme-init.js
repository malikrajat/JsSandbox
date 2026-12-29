try {
  var storedSettings = JSON.parse(localStorage.getItem('jssandbox:settings.v1') || '{}')
  if (storedSettings && typeof storedSettings.theme === 'string') {
    document.documentElement.dataset.theme = storedSettings.theme
  }
} catch (error) {
  // Use the default theme when stored settings cannot be read.
}
