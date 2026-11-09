PERMIT REVIEW DASHBOARD - TEST DEPLOYMENT (program version {VERSION})
==========================================================================

WHAT THIS IS
  The dashboard as a desktop program. A shortcut on the desktop opens it in
  its own window (no browser tabs, no black command window), closing the
  window quits it completely, and it keeps itself up to date from ONE shared
  folder. This package sets that folder up for testing at:

      {SHARE}

WHAT YOU NEED (on every computer that will use it)
  - Windows 10 or 11
  - Python 3.14 or newer, installed with "Add Python to PATH" ticked
  - Microsoft Edge (it comes with Windows)
  - Access to the F: drive (read access is enough)
  - The city network or VPN, to load the report


PART 1 - PUT THE PROGRAM ON THE SHARE (you, once)
  1. Open the folder "1_COPY_TO_SHARE" from this package.
  2. Copy EVERYTHING INSIDE it (not the folder itself) into:

         {SHARE}

     Afterwards that folder holds exactly three things:
         latest.txt          (one line: {VERSION})
         {VERSION}           (a folder: the program)
         Install             (a folder: what people double-click to install)

  3. PERMISSIONS - please do not skip this.
       Testers need READ access to {SHARE}.
       Only you (and other administrators) should have WRITE access.
     Every computer runs the program from this folder. Anyone who can write
     there can change what runs on every tester's PC.


PART 2 - INSTALL ON YOUR OWN COMPUTER FIRST
  1. Open  {SHARE}\Install
  2. Double-click  Install_Dashboard.bat . It takes a few seconds and ends
     with a message. Read the message. It should say the program is installed,
     that a shortcut was added, and:

         Updates: this computer follows {SHARE}
         (it publishes version {VERSION}).

     If the message contains the word WARNING, stop and send me its text.
  3. Double-click the new "Permit Review Dashboard" shortcut on your desktop.
  4. Work through TESTER_CHECKLIST.txt.


PART 3 - ADD TESTERS
  Give each tester TESTER_CHECKLIST.txt and the location
      {SHARE}\Install
  They do Part 2 (steps 1 to 4). Nothing needs administrator rights.


PART 4 - TEST AN UPDATE AND A ROLLBACK (recommended, about 5 minutes)
  Folder "2_OPTIONAL_UPDATE_TEST" holds a harmless "newer" copy of the same
  program, labelled {TEST_VERSION}. It exists only to prove updating works.

  1. Copy the folder named {TEST_VERSION} (inside 2_OPTIONAL_UPDATE_TEST) into
         {SHARE}
     next to the {VERSION} folder. Nothing changes for anyone yet.
  2. Open  {SHARE}\latest.txt  in Notepad. Change its one line from
     {VERSION} to {TEST_VERSION} and save it.
  3. On a computer with the program installed: close the dashboard if it is
     open, then double-click the shortcut. After a short pause it opens and
     the header shows  "Server v{TEST_VERSION}".
  4. ROLLBACK: change latest.txt back to {VERSION} and save. Open the shortcut
     again. The header shows  "Server v{VERSION}".

  A real release and a real rollback work exactly the same way.


PART 5 - WHEN TESTING IS APPROVED: MOVE TO PRODUCTION
  1. Copy everything inside {SHARE} to the production folder.
  2. In the production folder open  Install\launcher_settings.ini  in Notepad
     and change the  update_source  line to the PRODUCTION folder's path.
     Save. (Or ask me for a package built for the production path.)
  3. Make sure latest.txt there names the version you approved, and delete
     the {TEST_VERSION} test folder if you copied it.
  4. Everyone, testers included, runs  Install\Install_Dashboard.bat  from the
     PRODUCTION folder once. Running it again re-points that computer to
     production and replaces the test copy.
  Please do not simply rename the test folder: computers installed from it
  would lose the folder they update from.


IF SOMETHING GOES WRONG
  Send me: what you did, what you saw, a screenshot of any message, and these
  two files (paste this into the Explorer address bar to open the folder):
      %LOCALAPPDATA%\PermitDashboard\logs
        permit_dashboard.log       (always there)
        launcher_error.log         (only if the launcher itself failed)

  To remove the program from a computer: double-click Uninstall_Dashboard.bat
  (it is in the same Install folder).


WHAT IS IN THIS PACKAGE
  README_START_HERE.txt        this file
  TESTER_CHECKLIST.txt         what to check, and what to report
  1_COPY_TO_SHARE\             copy the CONTENTS of this to {SHARE}
  2_OPTIONAL_UPDATE_TEST\      the {TEST_VERSION} copy for the update test
