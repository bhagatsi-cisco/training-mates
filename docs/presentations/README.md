# Presentation Source

## Decks

- `training-mates-product-and-member-guide.pptx` — non-technical product pitch followed by a first-day workflow walkthrough. It is suitable for a product conversation or an onboarding session; choose the relevant section for the audience.
- `training-mates-technical-briefing.pptx` — current architecture, data boundaries, RAG, security constraints, scaling options and enterprise gaps.

Both decks use the actual local demo UI and clearly label simulated features, future proposals and unverified release gates. They make no claims about revenue, customers, market size, productivity gains or measured capacity.

## Regenerate

Install root development dependencies with `npm install`, capture fresh screenshots from the isolated demo, and run:

```bash
npm run presentations:build
```

The editable slide source is `generate.js`; captured demo screenshots are stored in `assets/`. Avoid real customer names, credentials, personal data and production screenshots in these assets. Replace the product and help screenshots after substantial UI or knowledge changes. Validate each result with `unzip -t` and review it in PowerPoint, Keynote or LibreOffice before presenting.

## Audience Notes

The product/member deck is intentionally split: its opening product and pilot slides are for non-technical stakeholders; its later slides cover controls, first-day use and feature boundaries for onboarding. The technical deck is for engineering, security, product and operations reviewers. The proposed enterprise integrations and readiness gates are roadmap items, not currently shipped functions.