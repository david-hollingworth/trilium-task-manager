# Task Manager for Trilium Next

> **AI-generated code.** The code in this repository, and this README, were generated using AI (Anthropic's Claude), to the author's requirements. It has been checked against a simulated Trilium and by the author in normal use, but has had no independent code review. It runs backend scripts that create, change and delete notes, so read it before you run it and **back up your notes first**.

A task manager that lives inside [Trilium Next](https://github.com/TriliumNext/Trilium): one JavaScript file, a dashboard, and entries in your day notes.

## Features

- Create, complete, reopen, archive and delete tasks, with sub-tasks
- Not started, In progress, Waiting (with what you are waiting on) and Done states
- Priority and impact from 1 to 5, colour-coded
- Contexts (places) and tags with type-ahead
- Optional start dates
- An arrow marking the next action in each project
- Due dates, with a collapsible **Due** panel
- Filters by several contexts and tags, due date, priority and impact, which you can save as named **views**
- Recurring tasks, including patterns such as "first Monday of the month"
- "Tasks due" and "Task log" sections in your day notes

Each task is an ordinary text note, so you can write whatever you like in it.

## Screenshots

### The task manager dashboard showing the task tree. 

<img width="2608" height="1724" alt="image" src="https://github.com/user-attachments/assets/7cd5bd04-0044-480a-9b04-7a3f72f1d01e" />

### The task form for adding or editing a task.

<img width="2322" height="852" alt="image" src="https://github.com/user-attachments/assets/392401e2-356b-487f-bcf8-3868dcc12ddc" />

### Creating and using a named view

<img width="2574" height="1035" alt="image" src="https://github.com/user-attachments/assets/a5ca8e43-bb0a-4a76-98f3-b522c4b157b6" />

<img width="2504" height="872" alt="image" src="https://github.com/user-attachments/assets/df858ed0-38a7-4e02-8f9e-75b85a7aa5ab" />

### Tasks due in the near future are displayed at the top of the daily journal page.

<img width="1432" height="411" alt="Tasks due today on the daily journal page" src="https://github.com/user-attachments/assets/6a57b49d-7cfe-4a46-8530-0ee99cb5a74b" />

## Requirements
 
- Trilium Next. Tested on **0.108.1** only.
- **Backend script execution enabled** (see below).
- A desktop app or desktop browser. Mobile has not been tested.
 
## Installation
 
### 1. Enable backend scripts
 
Trilium ships with backend scripting switched off.
 
- **Desktop app:** Settings → Security.
- **Server:** in `config.ini`, set the following and restart Trilium.
 
```ini
[Security]
backendScriptingEnabled=true
```
 
Backend scripts have full access to the server. Enable this only if you trust every script in your notes and everyone who can sign in.
 
### 2. Create the script note
 
1. Create a note called **Task Manager Script**.
2. Set its type to **JS frontend**.
3. Paste in the whole of `task-manager.js`.
4. Add the label `#run=frontendStartup`.
 
### 3. Create the dashboard note
 
1. Create a note called **Task Manager** and set its type to **Render Note**.
2. Add the relation `~renderNote` pointing at **Task Manager Script**.
3. Add the label `#tmRoot`. Use this label on one note only.
 
The two attributes look like this:
 
```
~renderNote=@Task Manager Script #tmRoot
```
 
### 4. Reload
 
Press **Ctrl+R**, then open **Task Manager**. A child note called **Tasks** is created to hold your tasks. A second, **Views**, is added when you save your first view.
 
### Updating
 
Replace the whole content of **Task Manager Script** with the new `task-manager.js` and press Ctrl+R. Your tasks are stored separately and are kept. Check the note's title before pasting: overwriting another script is easily done.
 
## User guide
 
### Adding tasks
 
- **Quick add:** type a title in the box at the top and press Enter.
- **+ Task:** opens the form with every field.
- **+ Sub-task:** adds a task beneath another one.
 
Priority and impact default to 3; **5 is highest**. Tasks are ordered by due date, then by priority × impact.
 
### Folding sub-tasks
 
Click the triangle beside a task to hide or show its sub-tasks. While they are hidden, the row says how many there are. **Expand all** and **Collapse all** above the list do every task at once.
 
Each browser or device remembers what you closed. While a filter or search is on, everything starts open so that no match is hidden; anything you close then stays closed only until the filters change. Adding a sub-task opens the tasks above it.
 
### Editing
 
Click a task's title. **Open note** (in the form) takes you to the task's note for longer details; save your changes first.
 
### Start and due dates
 
Both are optional, and a task can have either on its own. The start date cannot be after the due date. It is shown on the task as "Starts", or "Planned start" once the day has passed; it decides whether the task appears under the **Active** tab, but does not change the sort order or affect the day note.
 
When a task repeats, the start date moves by the same number of days as the due date, so the gap between them stays the same.
 
### Contexts and tags
 
Start typing to see the ones already in use. Click one, or choose with the arrow keys and Enter. Type a new one and press **comma** to add it exactly as typed. They are stored in lowercase. The suggestion list is built from your tasks, so one that no task uses disappears from it.
 
### Completing tasks
 
Tick the box beside a task, or set **State** to **Done** in the form. The done date is today.
 
- If it has open sub-tasks, you are asked first. Confirming completes them with the same date.
- Reopening a sub-task, or adding one, under a completed parent reopens the parent.
- Click the tick again to reopen a task.
 
### Next actions
 
Click the arrow (**➤**) on a task, or tick **Next action** in the form, to mark it as the next thing to do. The arrow turns green. Click again to remove the mark.
 
- Each parent task has at most one sub-task marked: marking another moves the arrow. Top-level tasks can each have their own.
- Completing or archiving a task clears its mark. The next copy of a repeating task starts without one.
- If a marked sub-task is completed, archived or deleted while others remain open, you are asked to choose the next one. **Not now** dismisses the question.
 
### In progress and waiting
 
A task is in one of four states: **Not started**, **In progress**, **Waiting** or **Done**.
 
- Press **Start** on a task, or set **State** in the form, to mark it In progress. The day this first happens is recorded and shown.
- Set **State** to **Waiting** and say what it is waiting on. Waiting tasks still appear as due. A task cannot be In progress and Waiting at once, but it keeps the date it was begun.
- **Resume** ends the wait: the task goes back to In progress if it had been begun, or to Not started if not. Reopening a completed task works the same way.
- Setting the state back to Not started clears the begun date.
- Starting or completing a sub-task marks its not-started parents as In progress. A waiting parent stays waiting, but counts as begun. Undoing the sub-task does not change the parent back.
- The next copy of a repeating task begins as Not started.
 
The start date is when you plan to start; In progress means that you have. Reaching the start date does not change the state.
 
### Archive and delete
 
- **Archive** hides a task and its sub-tasks and keeps the history. Find it under the **Archived** tab, where it can be restored.
- **Delete** (in the edit form) removes the task and its sub-tasks.
 
### Finding tasks
 
Use the **Open**, **Active**, **In progress**, **Waiting**, **Done** and **Archived** tabs and the filters beneath them.
 
- **Open** is everything unfinished, including waiting tasks and those that have not started.
- **Active** is what you could work on now: everything In progress, and not-started tasks with a start date of today or earlier, or no start date. A sub-task with no start date uses that of the nearest task above it, unless that task has already begun. A sub-task of a waiting task can still be active.
 
Search looks at titles and "waiting on" text, not note bodies.
 
| Filter | How it works |
|---|---|
| Contexts | Tick one or more. With two or more, choose **Any of these** or **All of these**. |
| Tags | The same: tick one or more, then **Any of these** or **All of these**. |
| Due date | **Overdue** (unfinished and due before today), **Due between** two dates (either may be left blank), **Due in the next** N days, weeks or months, or **No due date**. |
| Priority, Impact | Each is **any**, or a comparison with a level from 1 to 5: `=`, `≠`, `>`, `<`, `≥` or `≤`. Use both together, for example Priority ≥ 4 and Impact ≤ 2. |
 
- **➤ Next actions** shows only tasks marked as next actions. With the **Active** tab, it leaves out those that are waiting or have not started.
- **Any of these** means a task needs at least one of the ticked values (OR). **All of these** means it needs every one (AND). The choice is made separately for contexts and for tags, and is shown only once two or more are ticked. Different filters always combine with AND: a context, a tag, a due-date range and a priority level must all match.
- "Due in the next" runs from today to today plus N, inclusive, and does not include overdue tasks. A note under the filters shows the dates it is using.
- Any due-date filter other than "Any" hides tasks that have no due date, except **No due date**, which shows only those.
- The filters apply to each task, sub-tasks included. A sub-task that matches is shown under its parent; if the parent does not match, it is shown greyed out for context.
- When a context or tag filter is on, a new task starts with those contexts or tags: always with one, and with several only when **All of these** is chosen. If the due-date filter would hide a new task, you are told.
 
### Saved views
 
A view is the current tab and filters (including priority and impact) under a name, such as "Garden: next month". Use the **View** drop-down above the tabs.
 
- **Save as new view…** names the current filters. Names must be unique.
- Choosing a view applies it. If you then change a filter, it is marked **changed**; press **Update view** to keep the change, or choose another view or **Reset** to drop it.
- **Rename**, **Delete** (the tasks are not touched) and **Make default**. The default view opens when the dashboard starts, shown with a star.
- **Reset** returns to all open tasks.
 
Relative ranges are worked out each time you use the view, so "next 2 weeks" always means from today. Views are stored as small notes (label `#tmRole=view`) in a **Views** note beside **Tasks**, so they appear on every device that uses the same Trilium and in your backups. Do not rename or move them by hand; use the dashboard.
 
### The Due panel
 
Unfinished tasks due within seven days are grouped as Overdue, Today, Tomorrow, Within 3 days and Within 7 days. Click the **Due** heading to collapse it; a count for each group stays visible.
 
### Recurring tasks
 
Set **Repeat** in the task form.
 
| Repeat | Choices |
|---|---|
| Days | every N days |
| Weeks | every N weeks, on chosen weekdays |
| Months | every N months, on the same day, or on the first, second, third, fourth or last weekday |
| Years | every N years |
 
- **Counted from the due date:** for fixed commitments. If you are late, the next date skips to the future.
- **Counted from completion:** for upkeep, such as 30 days after you last did it. Weekday patterns are not available.
- **Ends:** never, on a date, or after a total number of times (the first one counts).
 
Completing a repeating task creates the next one, with the same note text, details and sub-tasks. It is created once, even if you reopen and complete the old one again. Sub-tasks completed along with their parent do not repeat by themselves.
 
A repeating task needs a due date. If you set or change a weekday pattern, the date moves to the first day that fits. A monthly task on the 31st uses the last day of shorter months.
 
To stop a series, set **Repeat** to **Never** on the open task. Deleting or archiving the open task also stops it.
 
### Day notes
 
- **Tasks due** sits at the top of today's note, with priority and impact badges and a line beneath it.
- **Task log** records the tasks completed and created that day. Automatically repeated copies are not listed as created.
 
Creating or completing a task will create today's note if necessary; a due list alone will not. Today's note is also checked every minute while Trilium is open. Past day notes are left as they were.
 
**Do not type inside these two lists.** Your edits there will be overwritten. Text elsewhere in the note is left alone.
 
## Data
 
Tasks are notes under **Tasks**; sub-tasks are child notes. Details are stored as labels beginning `tm` (for example `#tmStatus`, `#tmStart`, `#tmBegun`, `#tmDue`, `#tmStar`, `#tmRule`). Saved views are notes with `#tmRole=view` and the filters as JSON in the body; `#tmDefault` marks the default. Nothing is sent outside your Trilium instance.
 
## Known limitations
 
- A completion cannot be backdated, and nor can the day a task was begun.
- Date filters look only at the due date, not at the start, done or created date.
- A sub-task once failed to save for reasons never identified. The form now stays open and shows the error if a save fails.
 
## Licence
 
Copyright (C) 2026 David Hollingworth
 
This program is free software: you can redistribute it and/or modify it under the terms of the [GNU Affero General Public License](LICENSE) as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
 
This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the [licence](LICENSE) for details.
 
If you modify it and let others use your version over a network, the licence requires you to offer them its source.
 
Some ideas come from the task manager in the Trilium demo notes. Trilium Next is a separate project with its own licence.
 
