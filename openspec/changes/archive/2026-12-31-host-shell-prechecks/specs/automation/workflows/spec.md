## MODIFIED Requirements

### Requirement: Gate automatic prompts on an owner-approved precheck
The plugin SHALL run optional approved prechecks noninteractively using Pi's shell and configured timeout on the session's exact machine and working folder. It SHALL NOT restrict the host OS or fall back to another machine. It SHALL recheck approval and target identity before shell launch and prompt dispatch. Session Configure alone SHALL NOT grant shell authorization.

#### Scenario: Use the session host's shell
- **WHEN** a scheduled prompt is due and Pi can run the approved command through the session host's shell
- **THEN** the plugin runs it in the session's working folder without imposing a Linux or Bash requirement of its own
- **AND** the prompt proceeds only if the command exits with status zero.

#### Scenario: Reject a check that does not pass
- **WHEN** a precheck exits nonzero, times out, or fails to launch, including when Pi cannot find a shell
- **THEN** the scheduler does not send the prompt and shows a skipped run with a reason.

#### Scenario: Lose contact after submission
- **WHEN** the plugin cannot determine whether a submitted command ran
- **THEN** the run is Unknown and the plugin neither sends the prompt nor replays the command.

#### Scenario: Test a precheck
- **WHEN** an authorized owner confirms Test precheck
- **THEN** the plugin executes the draft command through the same host shell without sending a prompt or changing the schedule.

#### Scenario: Invalidate approval when the target changes
- **WHEN** the session moves to another host or folder, or the configured SSH destination changes
- **THEN** the precheck requires new approval; the scheduler does not run it against the new target under the old approval.

#### Scenario: Upgrade a precheck approved under the fixed Bash executor
- **WHEN** a stored precheck still has approval from the fixed Bash executor
- **THEN** the schedule definition remains intact, but the scheduler does not execute the check or send its automatic prompt until the owner confirms the precheck again.
