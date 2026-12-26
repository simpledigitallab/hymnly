# Deploying Hymnly 2.1.0

This release updates the existing Hymnly project in place. It does not require a new Supabase table or a new Supabase project.

## 1. Test the release

Use Node.js 20 or newer from the project folder:

```sh
npm test
```

All 37 tests should pass.

## 2. Replace the files in your existing GitHub repository

The easiest approach on a Mac is GitHub Desktop:

1. Download and unzip the `Hymnly-v2.1.0.zip` release.
2. Open GitHub Desktop and select your existing `hymnly` repository.
3. Choose **Repository → Show in Finder**.
4. Open the extracted `hymnly-v2.1.0` folder in another Finder window.
5. Copy the contents of the extracted folder into your existing local repository folder. Merge folders and replace files when macOS asks. Do not delete the existing `.git` folder in your repository.
6. Return to GitHub Desktop. Review the changed and new files.
7. Enter the summary `Release Hymnly 2.1.0` and choose **Commit to main** (or commit to your normal release branch).
8. Choose **Push origin**.

Do not upload the ZIP itself into the GitHub repository. Extract it and copy its contents into the existing repository.

## 3. Verify GitHub Pages

1. Open the repository on GitHub.
2. Select **Actions**.
3. Open the newest **Deploy Hymnly to GitHub Pages** run.
4. Wait for the workflow to finish successfully. It deploys the site and checks the live app, public catalog, new icon, and new JavaScript modules.
5. Open `https://simpledigitallab.github.io/hymnly/` in Safari.
6. If Hymnly was already installed on your iPhone, open it while online and allow the service-worker update to finish. If the app offers **Reload app**, save any edits first and then reload.

## 4. iPhone installation

If not already installed, open the site in Safari, tap **Share → Add to Home Screen**, and add Hymnly. The new 180 × 180 Apple Touch Icon is included.

## 5. Supabase

No database migration is required for this release. Favorites, recent songs, collections, and explicitly saved offline copies are stored locally in the browser. Existing saved private songs continue to use the existing Supabase `songs` table and RLS policies. The optional **Remember me on this device** setting stores the authentication session in browser local storage; use it only on a trusted personal device.

## Important online-source limitation

WorshipCommons remains the only online source in this release that Hymnly queries for lyrics and displays eligible public-domain results in-app. Google, Bing, HolyChords, and Hymnary are available as targeted discovery links. HolyChords in-app lyrics retrieval is not implemented because this project has not established an authorized API or permission for external display. Do not describe the discovery links as a HolyChords API integration.
