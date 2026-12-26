# Focus

## ADDED Requirements

### Requirement: Session plans

Focus SHALL let the user name plans made of focus and break steps with their own length, reorder steps by dragging or keyboard, duplicate, rename and delete plans, and choose the plan to run. The Pomodoro SHALL stay available.

#### Scenario: Run a plan

- **WHEN** the user starts a plan of 50, 10, 50 and 20 minutes
- **THEN** the steps follow each other in that order and only focus steps count as work

#### Scenario: Edit while it runs

- **WHEN** the plan is edited while a step runs
- **THEN** the running step keeps its length

#### Scenario: Older Vault

- **WHEN** a Vault saved before plans existed opens
- **THEN** its timer, settings and history are unchanged

### Requirement: Automatic steps

Focus SHALL offer to start breaks and to start focus automatically as two settings, both off by default.

#### Scenario: Only breaks

- **WHEN** automatic breaks are on and a focus step ends
- **THEN** the break starts, and after it Copper waits

#### Scenario: Computer slept

- **WHEN** the time of a step passed while the computer slept
- **THEN** at most that step is completed and no further focus time is counted

### Requirement: End of a step

The notification SHALL name the next step. Optional sounds SHALL play at the end of a step and at the end of a plan, with a way to hear them in settings.

#### Scenario: Next step

- **WHEN** a focus step ends before a break of 10 minutes
- **THEN** the notification says that focus is done and names the break

### Requirement: Plan timeline

The timer SHALL show all steps of the plan in order with their length, mark finished steps, and fill the current one.

#### Scenario: Second step

- **WHEN** the second of four steps is half done
- **THEN** the first is marked done, the second is wider and half full

