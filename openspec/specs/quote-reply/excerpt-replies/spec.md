# excerpt-replies Specification

## Purpose

Let readers reply to specific passages of an agent answer without quoting the entire answer or leaving the conversation.

## Requirements

### Requirement: Quote a selection from one finished answer

When the plugin is enabled and the reader can send in that conversation, the transcript SHALL offer **Quote selection** for a non-empty text selection wholly within one finished agent answer while the selection is visible in the transcript viewport. The action SHALL stay within that viewport.

#### Scenario: Select a passage
- **WHEN** a reader who can send selects words within one finished answer
- **THEN** the reader can activate **Quote selection** without losing the selected excerpt
- **AND** the existing whole-answer Quote action remains available

#### Scenario: Scroll a selection out of view
- **WHEN** the reader scrolls the selection fully out of the transcript viewport
- **THEN** the action hides instead of moving outside the transcript
- **AND** it reappears if the unchanged selection scrolls back into view

#### Scenario: No eligible answer selection
- **WHEN** the selection is empty, whitespace only, crosses answer boundaries, extends outside the answer body, or includes a still-streaming answer
- **THEN** the transcript does not offer **Quote selection** for that selection

#### Scenario: Read-only conversation or plugin disabled
- **WHEN** the reader cannot send in the selected answer's conversation or the plugin is disabled
- **THEN** the transcript does not offer **Quote selection**

### Requirement: Insert an excerpt as an editable draft quote

Activating **Quote selection** SHALL append only the selected passage as an editable quote at the end of the answer's conversation draft, regardless of the previous draft caret or selection. It SHALL preserve existing draft content, focus the composer below the quote, and not send a message.

#### Scenario: Preserve draft text when quoting
- **WHEN** the reader quotes an answer passage after leaving the draft caret or a draft text selection before the end of the draft
- **THEN** the quote appears after the existing draft text
- **AND** no existing draft text is replaced

#### Scenario: Reply to two excerpts
- **WHEN** the reader quotes a passage, types a reply, and quotes a second passage
- **THEN** the draft contains the first quote, its reply, and the second quote in that order
- **AND** the reader can write below the second quote and send the combined draft with the normal send action

#### Scenario: Quote from a subagent conversation
- **WHEN** the reader quotes a passage in a subagent conversation while the main conversation also has a draft
- **THEN** only the subagent conversation's draft changes
