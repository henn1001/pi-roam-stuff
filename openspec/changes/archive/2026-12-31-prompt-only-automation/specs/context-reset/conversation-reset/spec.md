# Conversation Reset Delta

## REMOVED Requirements

### Requirement: Reset context from an authorized schedule
**Reason**: Automation no longer schedules command actions. Interactive Reset context is unchanged.
**Migration**: Delete scheduled Reset context jobs before upgrading. Use the interactive Reset context command for future resets; leftover scheduled jobs do not run.
