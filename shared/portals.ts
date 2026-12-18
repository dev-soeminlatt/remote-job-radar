// Navigation links only. Never fetched or scraped by the application.
export const portals=[
  {name:"G2i (Ashby)",url:"https://jobs.ashbyhq.com/g2i",note:"Public Java opportunity found; local API connectivity could not be verified. Manual search only; check date and Myanmar eligibility."},
  {
    "name": "LinkedIn",
    "url": "https://www.linkedin.com/jobs/search/",
    "note": "Email parser only; manual search. No public job-search API."
  },
  {
    "name": "JobStreet",
    "url": "https://sg.jobstreet.com/java-jobs",
    "note": "Email parser only; SEEK partner API is not a public search feed."
  },
  {
    "name": "JobsDB",
    "url": "https://hk.jobsdb.com/java-jobs",
    "note": "Email parser only; verify residence and work authorization."
  },
  {
    "name": "Indeed",
    "url": "https://www.indeed.com/jobs?q=Java+remote",
    "note": "Email parser only; partner APIs require approval."
  },
  {
    "name": "Foundit",
    "url": "https://www.foundit.sg/search/java-jobs",
    "note": "Email parser only; manual personal search."
  },
  {
    "name": "SEEK",
    "url": "https://www.seek.com.au/java-jobs",
    "note": "Email parser only; most roles have country restrictions."
  },
  {
    "name": "Greenhouse",
    "url": "https://boards.greenhouse.io/canonical",
    "note": "Public company-board adapter; configure a board."
  },
  {
    "name": "Lever",
    "url": "https://jobs.lever.co/binance",
    "note": "Public company-board adapter; configure a board."
  },
  {
    "name": "Ashby",
    "url": "https://jobs.ashbyhq.com/camunda",
    "note": "Public company-board adapter; configure camunda or another verified board."
  },
  {
    "name": "We Work Remotely",
    "url": "https://weworkremotely.com/",
    "note": "RSS adapter; local connection timed out on audit."
  },
  {
    "name": "Himalayas",
    "url": "https://himalayas.app/jobs",
    "note": "Public API adapter; local connection timed out on audit."
  },
  {
    "name": "Remote OK",
    "url": "https://remoteok.com/remote-java-jobs",
    "note": "Public API adapter; local connection timed out on audit."
  },
  {
    "name": "DailyRemote",
    "url": "https://dailyremote.com/remote-java-jobs",
    "note": "Manual search; free automated retrieval permission not established."
  },
  {
    "name": "Jobgether",
    "url": "https://jobgether.com/remote-jobs",
    "note": "Manual search; no verified public free API."
  },
  {
    "name": "Wellfound",
    "url": "https://wellfound.com/jobs",
    "note": "Manual search; account may be needed. Check hiring locations."
  },
  {
    "name": "RemotePeople",
    "url": "https://remotepeople.com/",
    "note": "Recruitment service; no verified public discovery feed."
  },
  {
    "name": "Glints",
    "url": "https://glints.com/",
    "note": "Manual search; automated extraction requires permission."
  },
  {
    "name": "MyCareersFuture",
    "url": "https://www.mycareersfuture.gov.sg/",
    "note": "Singapore-focused; no verified permitted public discovery API."
  },
  {
    "name": "Breezy HR",
    "url": "https://breezy.hr/",
    "note": "Employer API requires access; public company careers pages for manual review."
  },
  {
    "name": "Working Nomads",
    "url": "https://www.workingnomads.com/jobs",
    "note": "Manual search; public feed permission not verified."
  },
  {
    "name": "Remote.co",
    "url": "https://remote.co/remote-jobs/developer",
    "note": "Manual search only; automated extraction prohibited."
  },
  {
    "name": "Remotive",
    "url": "https://remotive.com/remote-jobs/software-dev",
    "note": "Free API adapter; six-hour cooldown, 24-hour publication delay."
  },
  {
    "name": "FlexJobs",
    "url": "https://www.flexjobs.com/",
    "note": "Paid access excluded. Public preview only; never subscribe."
  },
  {
    "name": "Jobicy",
    "url": "https://jobicy.com/remote-jobs",
    "note": "Free API adapter; first keyword, three pages max; hourly cooldown."
  },
  {
    "name": "TokyoDev",
    "url": "https://www.tokyodev.com/jobs",
    "note": "Manual search; apply from abroad does not mean work from Myanmar."
  },
  {
    "name": "Japan Dev",
    "url": "https://japan-dev.com/remote-jobs-in-japan-worldwide",
    "note": "Manual worldwide search; Japan-only remote is not eligible."
  },
  {
    "name": "Arc.dev",
    "url": "https://arc.dev/remote-jobs/java",
    "note": "Manual search; account/vetting may apply."
  },
  {
    "name": "Remote Rocketship",
    "url": "https://www.remoterocketship.com/",
    "note": "Live API requires paid subscription; excluded. Public preview only."
  },
  {
    "name": "Arbeitnow",
    "url": "https://www.arbeitnow.com/",
    "note": "Additional free API candidate; Europe-focused, not integrated."
  },
  {
    "name": "Real Work From Anywhere",
    "url": "https://www.realworkfromanywhere.com/",
    "note": "Additional public RSS candidate; not integrated."
  }
];
export function portalSearch(url:string,keywords:string,market:string){return 'https://www.google.com/search?q='+encodeURIComponent('site:'+new URL(url).hostname+' '+keywords+' remote '+market);}
