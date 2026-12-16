# PREJOB production publishing

The GitHub branch main is the development source. The production branch contains only a validated release and is advanced without force by the release-promotion workflow. The cPanel account fetches production periodically.

## Deployment scope
- releases/ACP_SITE_FINAL.html → prejob.ro/index.html
- releases/RADAR_PREJOB_FINAL.html → radar.prejob.ro/index.html

A cPanel-side sync checks that the repository remote is the expected GitHub repository, has a clean working tree, and fast-forwards to the production commit. The configured cPanel deployment task invokes deploy-final.sh. It bootstraps only from an identical live baseline, skips unchanged page content, and refuses to overwrite a manual live edit that does not match the recorded last-deployment state. Before changing the pages it makes a private backup of both pages, stages replacements and restores the backup if publication fails.

The CI checks HTML release structure, official contact details, strategic-module labels and exercises the deployment script on disposable fixtures. These are automated smoke checks, not a substitute for editorial review or browser usability testing.

Monitoring: check cPanel deployment history and /home/prejobro/prejob-deploy-state plus the private job log. Do not edit the live HTML directly; commit edits to releases on GitHub, wait for validation and production promotion. To pause, disable the cPanel scheduled sync. Never force-push production or include API secrets in this public repository.
