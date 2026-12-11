# Permissions Matrix

Curators: **PRIMARY** = read/write on assigned students; **SECONDARY** = read-only. **PENDING** curators can only reach routes marked `@AllowPendingCurator` (activation, own profile).

| Capability | Admin | Curator (active) | Student |
|---|---|---|---|
| Create curator (PENDING) / edit any curator | Yes | No | No |
| Activate curator | No (self only) | Own profile only | No |
| Edit own curator profile (non-protected fields) | - | Yes | No |
| Admission cycles manage | Yes | Read | Read |
| View presence | Curators + students | Assigned students | No |
| Student citizenship / parent phone / program dates | Edit | Edit (PRIMARY, assigned) | View own citizenship; cannot edit; no write on dates/phone |
| Test score report link | Edit | Edit (PRIMARY) | View own |
| Subgroups manage | All | Authorised groups | No |
| Assign to subgroup | Yes | Own students | No |
| Milestone/task editing | Yes | PRIMARY | No |
| Review / approve submission (once) | Yes | PRIMARY | No |
| Assignments & goals curator filter | Yes | n/a (own scope) | n/a |
| Meetings | All curators | Own calendar | Book with own primary curator |
| Availability edit | Any curator | Own | No |
| Video lessons authoring | Yes | Yes (active) | No |
| Take lessons / quizzes | - | - | Yes (server-enforced sequence) |
| Learning reports | All | Assigned students | Own only |
| Statistics view / PDF | Platform-wide | Own roster | Own only |
| Google Calendar connect | Own account | Own account | Own account |

All checks are enforced server-side (`RolesGuard`, `OwnershipService`, service-level scoping); frontend hiding is cosmetic only.
