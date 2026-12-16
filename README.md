# A Task Manager for Trilium Next

> **AI-generated code.** The code in this repository was generated using AI (Anthropic's Claude), to the author's requirements. It has been checked against a simulated Trilium and by the author in normal use, but has had no independent code review. It runs backend scripts that create, change and delete notes, so read it before you run it and **back up your notes first**.

A task manager that lives inside [Trilium Next](https://github.com/TriliumNext/Trilium): one JavaScript file, a dashboard, and entries in your day notes.

## Features

- Create, complete, reopen, archive and delete tasks, with sub-tasks
- Open, Waiting (blocked), with what you are waiting on, and Done states
- Priority and impact from 1 to 5, colour-coded
- Contexts (places) and tags with type-ahead
- Due dates, with a collapsible **Due** panel
- Recurring tasks, including patterns such as "first Monday of the month"
- "Tasks due" and "Task log" sections in your day notes

Each task is an ordinary text note, so you can write whatever you like in it.

## Screenshots

<img width="1820" height="976" alt="Task Manager Dashboard" src="https://github.com/user-attachments/assets/27996290-5e9a-4c51-88b5-aeb5f18c1adf" />

The task manager dashboard showing the task tree. 

<img width="1408" height="597" alt="Adding a new task" src="https://github.com/user-attachments/assets/cc054c9f-ca55-4e66-80dd-077eb1ffa011" />

The task form for adding or editing a task.

<img width="1432" height="411" alt="Tasks due today on the daily journal page" src="https://github.com/user-attachments/assets/6a57b49d-7cfe-4a46-8530-0ee99cb5a74b" />

Tasks due in the near future are displayed at the top of the daily journal page.

## Requirements

- Trilium Next. Tested on **0.108.1** only.
- **Backend script execution enabled** (see below).
- A desktop app or desktop browser. Mobile works tolerably well.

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

1. Create a note called **Task Manager Script**. You can create this anywhere in the notes tree.
2. Set its type to **Code - JavaSscript (Trilium frontend)**.
3. Paste in the whole of `task-manager.js`.
4. In the attributes panel add the label `#run=frontendStartup`.

### 3. Create the dashboard note

1. Create a note called **Task Manager** and set its type to **Render Note**.
2. In the attributes panel add the relation `~renderNote=@` and select your  **Task Manager Script**.
3. Add the label `#tmRoot`. Use this label on one note only.

The two attributes look like this:

```
~renderNote=@Task Manager Script #tmRoot
```

### 4. Reload

Press **Ctrl+R**, then open **Task Manager**. A child note called **Tasks** is created to hold your tasks.

### Updating

Replace the whole content of the note **Task Manager Script** with the contents of `task-manager.js` and press Ctrl+R. Your tasks are stored separately. Check the note's title before pasting: overwriting another script is easily done.

## User guide

### Adding tasks

- **Quick add:** type a title in the box at the top and press Enter.
- **+ Task:** opens the form with every field.
- **+ Sub-task:** adds a task beneath another one.

Priority and impact default to 3; **5 is highest**. Tasks are ordered by due date, then by priority × impact.

### Editing

Click a task's title. **Open note** (in the form) takes you to the task's note for longer details; save your changes first.

### Contexts and tags

Start typing to see the ones already in use. Click one, or choose with the arrow keys and Enter. Type a new one and press **comma** to add it exactly as typed. They are stored in lowercase. The suggestion list is built from your tasks, so one that no task uses disappears from it.

### Completing tasks

Tick the box beside a task in the task tree, or set **State** to **Done** in the form. The done date is today.

- If it has open sub-tasks, you are asked first. Confirming completes them with the same date.
- Reopening a sub-task, or adding one, under a completed parent reopens the parent.
- Click the tick again to reopen a task.

### Waiting

Set **State** to **Waiting** and say what it is waiting on. Waiting tasks still appear as due.

### Archive and delete

- **Archive** hides a task and its sub-tasks and keeps the history. Find it under the **Archived** tab, where it can be restored.
- **Delete** (in the edit form) removes the task and its sub-tasks.

### Finding tasks

Use the **Open**, **Waiting**, **Done** and **Archived** tabs, the context and tag drop-downs, and the search box. Search looks at titles and "waiting on" text, not note bodies. **Open** includes waiting tasks.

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

Tasks are notes under **Tasks**; sub-tasks are child notes. Details are stored as labels beginning `tm` (for example `#tmStatus`, `#tmDue`, `#tmRule`). Nothing is sent outside your Trilium instance.

## Known limitations

- A completion cannot be backdated.
- The context and tag filters take one value each.
- A sub-task once failed to save for reasons never identified. The form now stays open and shows the error if a save fails.

## Licence

Copyright (C) 2026 David Hollingworth

This program is free software: you can redistribute it and/or modify it under the terms of the [GNU Affero General Public License](LICENSE) as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the [licence](LICENSE) for details.

If you modify it and let others use your version over a network, the licence requires you to offer them its source.

Some ideas come from the task manager in the Trilium demo notes. Trilium Next is a separate project with its own licence.
