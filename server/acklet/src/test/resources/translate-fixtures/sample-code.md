---
title: Acklet Release Guide
slug: acklet-release
---

# Deployment Overview

Follow the steps in `scripts/verify.mjs` before deploying to https://acklet.com/docs.

```bash
node scripts/verify.mjs -C
./mvnw test-compile
```

- Check `/etc/acklet/config.yaml` for runtime flags.
- Contact [Support Portal](https://support.acklet.com/help) with `{jobId}` if needed.
