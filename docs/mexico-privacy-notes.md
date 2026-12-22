# Mexico launch: privacy notes

Status: preliminary research updated 2026-12-18, not a reviewed compliance determination. Do not collect real student data or launch on the basis of these notes. The 2010 LFPDPPP was replaced by a new law published on 2025-03-20. A 2025-11-14 decree amended Article 4's supplementary-law clause; counsel should confirm the current consolidated text. Engage qualified Mexico privacy counsel and document the decisions below before deployment.

## Starting point

Mexico's current [Federal Law on Protection of Personal Data Held by Private Parties (LFPDPPP)](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf) sets general principles for private-sector processing, consent, privacy notices, sensitive data, security, transfers, and data-subject rights. The separate [General Law on the Rights of Children and Adolescents (LGDNNA)](https://www.diputados.gob.mx/LeyesBiblio/pdf/LGDNNA.pdf) recognizes children's rights to privacy and personal-data protection in Article 76. How these laws and the applicable state civil-law representation rules apply to this service, its age groups, and email-based parent approval requires counsel's determination. Student conversations may contain sensitive information even when the app does not request it.

## Decisions required before real data or launch

- Identify the responsible legal entity and applicable requirements for children of each supported age, including who can consent and how parental authority should be verified. The law references applicable civil-law representation rules; an email link alone has not been established as sufficient.
- Prepare and review the applicable privacy notices, including purposes, student and parent data, AI and email providers, transfers, and how rights and consent withdrawal can be exercised.
- Decide whether sensitive data may be processed, and determine the safeguards and consent needed if students disclose it.
- Select the email, AI, and hosting providers; review their contracts, locations, subprocessors, retention, training use, deletion, security, and suitability for children's data. OpenAI's current under-18 API guidance separately requires Zero Data Retention before processing personal data of children under 13 or the applicable digital-consent age.
- Define retention, account recovery, deletion, backup handling, access controls, breach response, and how requests from students and parents are verified and handled.
- Review whether the planned signup sequence may collect a student's email and grade before parent approval; adjust the flow and specification if needed.

The current code is a functional development foundation, not an implementation of these legal and operational decisions. Use synthetic data until counsel reviews the flow and the retention, deletion, recovery, and incident procedures are documented.

## Source refresh: 2026-12-18

This is a source update for counsel, not a legal determination. The current LFPDPPP was published 2025-03-20. The 2025-11-14 decree amended Article 4's supplementary-law clause; the current Chamber of Deputies text labels the LFPDPPP's last reform as 2025-11-14. The LFPDPPP provides general requirements for processing and consent; the child-specific privacy right appears in Article 76 of the separate LGDNNA. Do not carry provisions from the abrogated 2010 LFPDPPP into the current analysis without checking their status. See the [current LFPDPPP](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf), the [2025-03-20 DOF publication](https://www.dof.gob.mx/nota_detalle.php?codigo=5752569&fecha=20/03/2025), the [2025-11-14 DOF decree](https://www.dof.gob.mx/nota_detalle.php?codigo=5773097&fecha=14/11/2025), and the [current LGDNNA](https://www.diputados.gob.mx/LeyesBiblio/pdf/LGDNNA.pdf).

The LFPDPPP includes duties for privacy notices, security measures proportionate to risk, notice of significant breaches, confidentiality, international transfers, and ARCO rights. See Articles 14–20, 21–36 in the [official current text](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf). Article 8 addresses express written consent for sensitive personal data. Counsel should determine how these provisions interact with the LGDNNA and civil-law representation rules for this product, including for student email, parent email, grades, tutoring messages, crisis disclosures, provider transfers, and deletion.

OpenAI's current [Under-18 API guidance](https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance) says not to process personal data of children under 13 or the applicable age of digital consent through OpenAI services without first implementing Zero Data Retention. It also calls for age-appropriate safeguards, monitoring/reporting, and age assurance where appropriate. OpenAI's [Services Agreement](https://openai.com/policies/services-agreement/) requires customers to obtain required consents and not allow minors to use the services without parent or guardian consent. These provider requirements do not establish that Tutor IA's email-confirmation flow is legally sufficient. Confirm current API eligibility, ZDR approval/configuration, and provider terms directly before live use.

### Product and implementation facts for counsel

- Signup collects student email, parent email, grade, and password before the parent approval link is confirmed.
- The app's parent-link flow is email based. It does not independently verify parental authority or age.
- The parent supplies an OpenAI API key; the app encrypts it at rest. Student prompts and conversation records are stored in the app database and sent to the provider for ordinary tutoring requests.
- A deterministic English-language crisis response can be stored in conversation history. The app has no human monitoring or escalation service.
- Synthetic-only use remains the intended state until counsel has approved the collection and processing design. The account-enabled live-provider integration has not been configured on the iMac as of this note.

### Counsel decisions still needed

1. Identify the responsible entity, roles, and applicable federal/state rules for each launch age and location.
2. Determine the lawful basis, consent form, age threshold, guardian authority verification, and whether any data may be collected before that confirmation.
3. Review privacy notices and specific purposes, including AI processing, email, hosting, international transfers, retention, and provider subprocessors.
4. Decide whether student messages may include sensitive data; set safeguards and obtain any required express consent.
5. Approve access, correction, deletion, objection, consent withdrawal, retention, backup, incident response, and account-recovery procedures for both student and guardian requests.
6. Confirm OpenAI eligibility, data-retention configuration (including any under-13 ZDR condition), and the parent API-key design for this hosted product.

**Task 1.3 remains open** until counsel has reviewed and recorded these decisions. Do not treat this research refresh as approval to use real student data or launch.
