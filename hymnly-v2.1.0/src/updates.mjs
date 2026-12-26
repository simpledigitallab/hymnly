export async function registerUpdates({
  serviceWorker,
  page,
  document,
  isOnline,
  hasUnsavedWork,
  showMessage,
  reload,
}) {
  if (!serviceWorker) return;
  let hadController = Boolean(serviceWorker.controller);
  let reloading = false;

  serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) {
      hadController = true;
      return;
    }
    if (reloading) return;
    if (hasUnsavedWork()) {
      showMessage("An update is ready. Save your changes, then reload to update.", true);
      return;
    }
    reloading = true;
    reload();
  });

  try {
    const registration = await serviceWorker.register("./sw.js", { updateViaCache: "none" });
    const check = () => {
      if (isOnline()) {
        registration.update().catch(() => {
          showMessage("Could not check for app updates. Reopen Hymnly when online.", false);
        });
      }
    };
    check();
    page.addEventListener("online", check);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") check();
    });
  } catch {
    showMessage("App updates could not be enabled. Reopen Hymnly when online.", false);
  }
}
