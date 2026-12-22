# Spec Delta

## ADDED Requirements

### Requirement: List effective model settings
Project and session list rows SHALL include provider account identity, official provider type ID, readable provider name, model ID and thinking level, or null when no model is selected. Projects SHALL report inherited defaults for new sessions; sessions SHALL report the effective settings of the main conversation.

#### Scenario: No model selected
- **WHEN** a listed project or session has no model selected
- **THEN** its model settings are null.

### Requirement: Configure model before input
Send SHALL accept an optional model selection and validate it against models available to the session before changing settings or sending. A valid selection SHALL persistently configure the session and its main conversation before input is submitted. An omitted thinking suffix SHALL preserve the effective thinking level; unsupported or unresolvable choices SHALL fail without changes or input.

#### Scenario: Configuration succeeds but send fails
- **WHEN** model configuration succeeds and input submission subsequently fails
- **THEN** the selected model remains configured and the API reports the send failure.

#### Scenario: Invalid selection
- **WHEN** the requested provider, model or thinking level is unknown, ambiguous or unsupported
- **THEN** the API rejects the request without configuring or submitting input.

#### Scenario: Retry without model
- **WHEN** input is sent without a model selection
- **THEN** the API leaves model settings unchanged and preserves existing send behavior.
