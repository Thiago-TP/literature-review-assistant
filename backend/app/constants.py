"""Values the rest of the app treats as fixed."""

# The rating scale, in stars. Half stars are allowed, so the step is 0.5.
MAX_RATING: float = 5.0

# The protected field that decides whether a paper belongs in the review, and
# its level for one that does not. Protected tags cannot be renamed, so these
# names identify them for good.
ADHERENCE_FIELD = "Adherence"
INSUFFICIENT_ADHERENCE = "Insufficient"

# Protected tag fields seeded automatically into every new project.
REQUIRED_FIELDS: dict[str, list[str]] = {
    ADHERENCE_FIELD: [INSUFFICIENT_ADHERENCE, "Partial", "Sufficient"],
    "Contribution Type": ["Improvement", "New Method", "Review", "Other"],
}
