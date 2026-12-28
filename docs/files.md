# Locks, folder templates, cards and tables

[Back to the README](../README.md)

## Lock a file or folder

Right-click a file or folder and choose **Lock** or **Lock folder**. Copper, its command line and connected AI tools then can't change, rename, move or delete it. A locked folder also refuses new files. You can still read, search and copy what is in it.

A locked file shows a bar with **Unlock**. To see every lock, run **Show locked files and folders** from the command palette. There you can also remove the lock of a file that is gone.

- Other programs can still change a locked file. A lock is a protection against mistakes, not a password.
- When you rename a note or a tag, locked notes stay as they are, and Copper names them.
- You can still comment on a locked note, because comments are not saved in the note.
- Journal entries can't be locked. Daily notes can.

Copper saves the list in `.copper/locks.json` in your Vault. If this file is damaged, Copper stops all changes to your files until you fix or remove it.

If two computers change the list before they sync with Git, Copper joins both changes. A lock that was synced first follows a file or folder that the other computer renamed meanwhile. If the rename was synced first, the sync asks you to unlock the file. Lock it again under its new name after the sync.

## Choose a template for a folder

Right-click a folder and choose **Template for new notes…**. New notes in this folder start from it, also in folders below that have no template of their own. Daily notes use it when you have not chosen a daily template.

If the template is gone, the note starts empty and Copper says why. A new note in a view of the folder starts from the template too, and also gets the properties and the tag that the view filters on.

## Show notes as cards

Right-click a folder and choose **Show as cards**, or choose cards in a saved view. A card has the first picture of the note, its title, the start of the text and its tags. Use the arrow keys to go from card to card. A folder that you show as cards goes back to its list when you restart Copper. A saved view stays as cards.

## Understand and clean a CSV file

Rest the pointer on the name of a column, or open the menu of the column, to see what it holds: the kind of values, empty cells, different values, the smallest and the largest. Columns of numbers also have an average, a total and a spread.

**Clean up** can:

- remove repeated rows,
- trim spaces around text,
- split a column at a sign. The first column stays, and the new ones are beside it.

You see what changes before you agree, and one undo takes it back. Other cells stay as they are written.
