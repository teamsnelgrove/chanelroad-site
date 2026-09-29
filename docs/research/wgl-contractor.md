# Who did the fall 2025 gas work on Chanel Road?

Researched 2026-09-29. Goal: name the contractor behind Washington Gas's
fall 2025 SAVE pipe replacement in the neighborhood (Chanel Rd, Sleepy Hollow
Rd, Wyndhill Dr, Victoria Oaks Trl), and find a professional way to reach the
field manager who worked with residents.

## Bottom line

- **The contractor is still unconfirmed.** No public source ties a contractor
  name to this neighborhood's project.
- **The candidate list is short and official.** Washington Gas names the
  contractors it uses for Virginia construction: Williams Meter, InfraSource,
  Northern Pipeline Construction (NPL), Precision Pipeline Solutions (PPS),
  R. B. Hinkle, Team Fishel, and Hydromax
  ([Construction Processes page](https://www.washingtongas.com/safety-education/education/construction-processes)).
  The same list appears in an
  [Internet Archive copy from 2025-10-18](https://web.archive.org/web/20251018073650/https://www.washingtongas.com/safety-education/education/construction-processes),
  while the work was under way.
  For main-and-service replacement, the likely crews are InfraSource, NPL,
  PPS, or Team Fishel. Williams Meter does meter work, Hydromax does
  cross-bore inspection, and R. B. Hinkle is mostly civil work and paving.
  I didn't verify that split for this project; it comes from what each
  company says it does.
- **The fastest way to confirm is Washington Gas's Virginia SAVE
  construction managers.** Washington Gas lists them by name with direct
  lines (see below). Any of them can say which contractor held the Chanel
  Road job and pass along an interview request.
- **202-768-5671 shows up nowhere public.** Searching it verbatim (and as
  `(202) 768-5671`, `2027685671`, `202.768.5671`) found no company page,
  listing, or filing. It fits a field manager's personal or work cell, but
  the only way to confirm that is to call or text it. That's Peter's
  decision.

Confidence: **high** that the contractor is on the Washington Gas Virginia
list above, **low** on which one.

## Evidence by route

### 1. The pre-project letter

Washington Gas mails a letter before each project that lists "the names and
contact numbers of assigned project personnel," then leaves a door hanger. A
copy kept by Peter or a neighbor would answer the question outright. Email
wasn't searched.

### 2. Washington Gas project map

The project map ([activitymaps.washingtongas.com](https://activitymaps.washingtongas.com/))
reads from `/api/MapsAPI/mapdata`. Each project record has a BCA job number,
streets, dates, status, and a polygon. **It has no contractor field.** It
lists only current and upcoming projects, and nothing near Chanel Road
appears today.

An Internet Archive capture of the old map API from 2025-08-06
(`/webapi/activities/getallactivities`) doesn't show the neighborhood
either. The closest SAVE projects then were Chaco Rd (BCA 309585, from
2025-08-11) and Elmdale Rd (BCA 309514, from 2025-08-11), both about 2 km
southeast. So the Chanel Road job was probably posted after August 6, 2025.
No later snapshot of the data exists.

### 3. VDOT permits

Since January 1, 2025, Va. Code § 33.2-280.2 has required VDOT to publish
utility permits for work in residential neighborhoods, including "the
company administering such work." VDOT publishes them on the
[Neighborhood Utility Permits](https://experience.arcgis.com/experience/acb7727f09c64e978d1df0dba18a5b9d/)
map (feature service `services.arcgis.com/p5v98VHDX9Atv3l7/.../Neighborhood_Utility_Permits/FeatureServer`).

- Its fields are `CUSTOMER_NAME`, `PERMIT_NUMBER`, `ANTICIPATEDSTART`, and
  `ANTICIPATEDCOMPLETE`. `CUSTOMER_NAME` is the permit holder
  ("Washington Gas Light"), not the contractor.
- The law requires records to be deleted 90 days after the work is done, so
  the fall 2025 permit is gone. No active permit crosses the neighborhood's
  lots today.
- Nearby Washington Gas permits still listed, for context: 947-157855
  (starts 2025-10-01, about 1.7 km southwest), 947-158113 (starts
  2025-10-06, about 1.4 km northeast), and 947-160738 (starts 2026-08-04,
  about 900 m north-northwest). None of them is on Chanel Road.
- The Internet Archive has no copy of this service.

**Update (coordinator, 2026-09-29):** the Chanel Rd permit *is* still public,
in VDOT's full land use permit service (LUPS,
`vdotgisportal.vdot.virginia.gov/env/rest/services/LUPS_LU_PROD/LUPS_Permit_View/FeatureServer`),
not the 90-day neighborhood map above. **Permit 947-157134**: Washington Gas
SAVE job, 605 ft of new main, 615 ft abandoned, 10 services replaced, work
pit at 3700 Chanel Rd, approved 2025-06-29, now closed. Its agent-name field
is empty, and it's filed under a placeholder point in Louisa County, which
is why a map search misses it. The unpublished attachments (customer
affected list, traffic plan) may name the contractor. Cite this permit
number in the request below.

**Follow-up:** VDOT's Fairfax/Arlington permit office (703-259-1773,
novafairfaxpermits@vdot.virginia.gov) or a VDOT FOIA request can pull the
2025 land use permit for Chanel Rd and Sleepy Hollow Rd. The permit file
often names the contractor or the utility's on-site agent. VDOT asks for the
route number in every request; Chanel Rd's route number is on VDOT's route
map. Gas mains in VDOT right-of-way don't need a Fairfax County permit, so I
didn't search the county's PLUS portal.

### 4. SCC filings

Washington Gas filed to amend and extend its SAVE plan in Case
PUR-2025-00124 (August 4, 2025). SAVE filings report spending and miles by
program, and I found no contractor names by project in them. Low yield; I
didn't pull the full docket.

### 5. Community and news

Searches of Annandale Today, Mason District news, and general web results
found nothing about gas work on Chanel Road in 2025. Nextdoor and neighborhood
listservs can't be searched from here.

## Contact routes

All of these are published by Washington Gas on its
[Construction Processes page](https://www.washingtongas.com/safety-education/education/construction-processes),
as checked 2026-09-29. The managers and the director are the same in the 2025-10-18 archived copy.

| Who | Role | Phone | Email |
|---|---|---|---|
| Stephen Lincoln | Manager Construction, VA SAVE projects | 703-750-4739 | slincoln@washgas.com |
| Louis Guidry | Manager Construction, VA SAVE projects | 703-217-5244 | lguidry@washgas.com |
| Kelcey Wilson | Director, VA Construction | 703-750-4483 | kwilson@washgas.com |
| Washington Gas Construction (VA and MD) | general line | 703-750-5100 | construction@washgas.com |

Recommended order:

1. Email one of the two SAVE managers, copying construction@washgas.com.
   Ask which contractor did the Chanel Road job and whether they'll forward
   an interview request to its field supervisor.
2. If that goes nowhere, try Washington Gas media relations (the Press
   link on washingtongas.com). An interview for a neighborhood site may go
   through them anyway.
3. Once the contractor is known, contact its office directly. Each
   company's site is linked from the Washington Gas page: infrasourceus.com,
   gonpl.com, precisionpipelinesolutions.com, teamfishel.com.
4. Peter's call: text 202-768-5671 directly.

## Draft message

> Subject: Chanel Road SAVE project (fall 2025): request to talk with the field supervisor
>
> Hello Mr. Lincoln,
>
> I live on Chanel Road in Annandale (Mason District), where Washington Gas
> replaced gas mains and service lines under the SAVE program in fall 2025.
> I run chanelroad.org, a small site about our neighborhood for residents,
> many of them older, and I'd like to write about how the project went.
>
> Could you tell me which contractor did the work? And could you pass along
> a request to talk with the field supervisor who worked with residents?
> I'd like to ask them about planning a job street by street, what they deal with in older neighborhoods, and what
> residents should know. A 20-minute call is plenty, at a time that suits
> them. I'll share a draft before anything goes up.
>
> Thank you,
> Peter Snelgrove
> [phone] · chanelroad.org

A short text version, if Peter decides to use the cell number:

> Hi, this is Peter Snelgrove on Chanel Road in Annandale. I think you ran
> the Washington Gas pipe replacement here last fall. I write a neighborhood
> site (chanelroad.org) and would love 20 minutes to ask how a job like that
> gets run. No pressure either way. Thanks!

## Still unconfirmed

- Which contractor did the work. Washington Gas's pre-project letter, a door
  hanger, a neighbor's copy, the 2025 VDOT permit file, or a SAVE manager
  would each answer this.
- Whether 202-768-5671 belongs to that contractor's field manager.
- The project's BCA job number and exact dates. It isn't in any saved copy
  of the Washington Gas map; a SAVE manager could provide it.
