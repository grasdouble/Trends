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

**Window**:
The period over which a rise in stars is measured: 24 hours, 7 days, 14 days or 1 month. A **Repository** can be **Trending** in one **Window** and not in another.
_Avoid_: Period, range, timeframe

**Trend score**:
The measure of how fast a **Repository**'s stars rise relative to its size over a **Window**, used to rank **Trending** repositories.
_Avoid_: Rank, rating, velocity

**Profile**:
The tastes (languages and topics) and exclusions a **User** can declare, and change at any time. It is optional. Tastes select what **For you** shows; exclusions remove repositories from every view. Neither changes the ranking.
_Avoid_: Preferences, account

**Filter**:
A language or topic the **User** picks to narrow **All** or **For you** for a while. Filters add up: a **Repository** must match all of them. Unlike the **Profile**, they are not tastes nor exclusions, and they can be shared in a link. They change neither the **Trend score** nor the rank of what they keep.
_Avoid_: Preference, taste, exclusion, tag

**Suspect**:
The level of a **Repository** whose activity is clearly unusual compared to its stars. It is an estimate, not a judgment on the repository or its owner. It is hidden from **All** and **For you** unless the **User** asks to see only the **Suspect** ones, and its **Trend score** does not change.
_Avoid_: Fake, bought, fraudulent, spam

**Caution**:
The level of a **Repository** with weaker signs of unusual activity compared to its stars than a **Suspect** one. It stays visible, with a warning.
_Avoid_: Suspicious, risky, unsafe

**Daily ranking**:
The **Trending** repositories of one past day, ranked by the **Trend score** they had that day. The **User**'s current **Profile** and **Dismissed** repositories apply to it, and so do the latest known **Suspect** and **Caution** levels.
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
A **Repository** the **User** rejects. It is never a **Recommendation** again, even if it becomes **Trending**, unless the **User** restores it.
_Avoid_: Hidden, ignored, blocked

**All**:
The view of every **Trending** **Repository**, minus the ones the **Profile** excludes and the **Dismissed** ones. **Suspect** ones are hidden unless the **User** asks to see only them.
_Avoid_: Global, explore

**For you**:
The part of **All** that matches the **User**'s tastes. Like **All**, it hides **Suspect** ones unless the **User** asks to see only them.
_Avoid_: Personalized, feed
