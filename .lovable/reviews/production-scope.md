# Production-readiness scope

The requested safeguards will preserve Supabase sign-in, medical rules, moderation decisions, Google Health day totals, and the existing designs.

This runtime cannot safely share MongoDB connections, promises, queues or patient-data caches across requests. Browser query caching and optional Redis REST caching replace the proposed memory fallback; hosting owns compression.

Automatic backups need an approved private storage destination. A durable background worker and an OTLP collector need provider configuration; no patient information will be transmitted to an unchosen destination. Custom request limits need confirmation because no standard limiter exists.
