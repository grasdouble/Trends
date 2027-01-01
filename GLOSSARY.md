# Trends

A web app that recommends rising public GitHub repositories to its users.

## Language

**User**:
A person who uses the app and has their own **Profile**, **Saved** and **Dismissed** repositories.
_Avoid_: Owner, account, member

**Repository**:
A public repository hosted on GitHub; the only kind of thing that can be recommended.
_Avoid_: Project, package, repo

**Trending**:
The state of a **Repository** whose stars are rising fast relative to its size over a **Window**, above a minimum number of stars gained. It is neither total popularity nor a copy of GitHub's own trending page.
_Avoid_: Popular, hot, top

**Emerging**:
The state of a small, established **Repository** that gains stars much faster than it usually does: fewer than 1,000 stars 7 days ago, created at least 30 days ago, and an **Acceleration** of at least 2. It compares the repository with its own past, while **Trending** compares its rise with its size: a repository can be either, both or neither. It is also the name of the view that lists them, minus the ones the **Profile** excludes and the **Dismissed** ones; tastes do not matter there.
_Avoid_: Trending, rising, promising, breakout

**Acceleration**:
How many times its usual week a **Repository** gained over the last 7 complete days, used to rank **Emerging** repositories. The usual week is the median of up to 8 weeks before, counting only full weeks since the repository was created, and counts as at least 10 stars.
_Avoid_: Trend score, growth, velocity

**Window**:
The period over which a rise in stars is measured: 24 hours, 7 days, 14 days or 1 month. A **Repository** can be **Trending** in one **Window** and not in another.
_Avoid_: Period, range, timeframe

**Candidate**:
A **Repository** whose stars are measured to tell whether it is **Trending** or **Emerging**. One that is not a candidate is missed, however fast it rises.
_Avoid_: Prospect, entry

**Sweep**:
The daily reading of the stars of every recent **Repository** that has enough of them, to find the **Candidates** that seem to rise the fastest. It only chooses what to measure: it never decides that a repository is **Trending** or **Emerging**.
_Avoid_: Scan, crawl, search

**Trend score**:
The measure of how fast a **Repository**'s stars rise relative to its size over a **Window**, used to rank **Trending** repositories.
_Avoid_: Rank, rating, velocity

**Profile**:
The tastes (languages and topics) and exclusions a **User** can declare, and change at any time. It is optional. Tastes select what **For you** shows; exclusions remove repositories from every view. Neither changes the ranking.
_Avoid_: Preferences, account

**Filter**:
A language or topic the **User** picks to narrow **All**, **For you** or **Emerging** for a while. Filters add up: a **Repository** must match all of them. Unlike the **Profile**, they are not tastes nor exclusions, and they can be shared in a link. They change neither the **Trend score**, the **Acceleration** nor the rank of what they keep.
_Avoid_: Preference, taste, exclusion, tag

**Suspect**:
The level of a **Repository** whose activity is clearly unusual compared to its stars. It is an estimate, not a judgment on the repository or its owner. It is hidden from **All**, **For you** and **Emerging** unless the **User** asks to see only the **Suspect** ones, and neither its **Trend score** nor its **Acceleration** changes. It never takes the place of another repository in the data.
_Avoid_: Fake, bought, fraudulent, spam

**Caution**:
The level of a **Repository** with weaker signs of unusual activity compared to its stars than a **Suspect** one. It stays visible, with a warning.
_Avoid_: Suspicious, risky, unsafe

**Daily ranking**:
The **Trending** and **Emerging** repositories of one past day, ranked by the **Trend score** or the **Acceleration** they had that day. The **User**'s current **Profile** and **Dismissed** repositories apply to it, and so do the latest known **Suspect** and **Caution** levels.
_Avoid_: Archive, history, snapshot

**Rank change**:
The number of ranks a **Repository** gained or lost since the closest earlier **Daily ranking**, in the same view and **Window**. The **User**'s current **Profile** and **Dismissed** repositories and the latest known **Suspect** levels apply to both days; **Filters** never change it. A repository that was not in that earlier ranking is New: this says nothing about its age.
_Avoid_: Progression, movement, evolution

**Recommendation**:
A **Trending** **Repository** presented to a **User**, ranked by **Trend score**. A repository that is not trending is never a recommendation.
_Avoid_: Suggestion, result

**Saved**:
A **Repository** the **User** keeps in order to come back to it.
_Avoid_: Bookmarked, favorite, starred

**Dismissed**:
A **Repository** the **User** rejects. It is never a **Recommendation** again, nor listed in **Emerging**, even if it becomes **Trending** or **Emerging**, unless the **User** restores it.
_Avoid_: Hidden, ignored, blocked

**All**:
The view of the best **Trending** **Repositories** of the day, minus the ones the **Profile** excludes and the **Dismissed** ones. **Suspect** ones are hidden unless the **User** asks to see only them.
_Avoid_: Global, explore

**For you**:
The part of **All** that matches the **User**'s tastes. Like **All**, it hides **Suspect** ones unless the **User** asks to see only them.
_Avoid_: Personalized, feed
