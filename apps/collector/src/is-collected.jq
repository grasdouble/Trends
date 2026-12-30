# Whether trends.json is the complete collection of the day, which starts at 09:00 UTC (yesterday's before that time).
# A partial one does not count: its run stopped before the end.
(((now - 32400) / 86400 | floor) * 86400 + 32400) as $boundary
| .isPartial != true and (.generatedAt | sub("\\.[0-9]+Z$"; "Z") | fromdate) >= $boundary
