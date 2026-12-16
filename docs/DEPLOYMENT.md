# PREJOB production publishing

The GitHub branch main is the development source. The production branch contains only a validated release and is advanced without force by the release-promotion workflow. The cPanel account fetches production periodically.

## Deployment scope
- releases/ACP_SITE_FINAL.html → prejob.ro/index.html
- releases/RADAR_PREJOB_FINAL.html → radar.prejob.ro/index.html

A cPanel-side sync checks that the repository remote is the expected GitHub repository, has a clean working tree, and fast-forwards to the production commit. The cPanel Cron Jobs sync runs every five minutes and invokes deploy-final.sh directly after a successful fast-forward to production; it does not depend on a cPanel API token. The UAPI CLI was unavailable inside the hosting account's cron environment, so automatic deployments use the existing tested deployment script. It bootstraps only from an identical live baseline, skips unchanged page content, and refuses to overwrite a manual live edit that does not match the recorded last-deployment state. Before changing the pages it makes a private backup of both pages, stages replacements and restores the backup if publication fails.

The CI checks HTML release structure, official contact details, strategic-module labels and exercises the deployment script on disposable fixtures. These are automated smoke checks, not a substitute for editorial review or browser usability testing.

Monitoring: check /home/prejobro/prejob-deploy-state and /home/prejobro/prejob-deploy-validation.log. The native cPanel last-deployment badge may not reflect direct cron executions. Do not edit the live HTML directly; commit edits to releases on GitHub, wait for validation and production promotion. To pause, disable the cPanel scheduled sync. Never force-push production or include API secrets in this public repository.

## Technical monitoring
The separate cPanel monitor runs against the same sync lock and reads the private validation log, local approved commit, clean worktree, release contents and last deployment SHA-256 state. It never writes published pages or changes Git. Configure PREJOB_NOTIFY_TO privately in the Cron Jobs command, never in the repository. The monitor submits mail only when an incident fingerprint changes, clears the fingerprint silently on recovery, and retries alert submission after a transport failure. Keep the private monitor log at /home/prejobro/prejob-monitor.log and incident state at /home/prejobro/prejob-monitor-incident. The synchronization log is considered stale after 15 minutes. CI runs failure/deduplication/recovery and drift fixtures using a fake mail transport. The server's local mail submission does not prove inbox delivery, and complete server outages require independent external monitoring.
