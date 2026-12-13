# Score Converter

Open printed music and get a score you can play, change and save.

## Scores without barlines in version 5.26

Scan the original PDF again if an older scan stops early. Saved scores keep the notes recognised when they were created.

When a long line has no internal barlines, the scanner compares the durations of the voices to estimate how much music the line contains. Check any timing warnings against **Original page**. The editable notation may show barlines and tied notes to fit the time signature. The original pages keep the printed layout.

In exported players, **Follow** keeps the staves of a line together when they fit on screen. The converter now uses the audio clock to decide when playback has finished, including after a browser audio interruption.

## Offline rehearsal player and sound bank in version 5.25

Choose a **Part** and pick its instrument in **Sound** on the main toolbar. Press **♫** to try it. For keyboard staves, **Both hands** changes the paired hand at the same time. Untick it to give each hand a different sound. Each of the 44 sounds runs locally using Web Audio synthesis. The bank includes pianos, harpsichords, Klavier, Clavinet, organ stops, classical guitar, harps, choir, orchestral sections and electronic sounds.

Choose **Save → Export player HTML** to make one file you can open in a browser without the converter or an internet connection. The file contains every part, the full notation, any scanned page images and the current tempo, transposition, instruments and mix. Muted parts are included and can be heard by changing the mix. Check that the original pages and annotations are suitable to share.

Open the downloaded HTML in a browser and press **Play**. Use **Parts** to adjust voices, volume or instruments. Select a note or drag the time slider to jump. **Follow** tracks the sounding notes. Scanned music includes an **Original pages** and **Notation** selector. The player is for rehearsal. Use **Save score** in the converter to keep an editable copy.

## Tempo and scan progress in version 5.24

**Tempo** shows quarter notes per minute. The player reads MIDI tempo, MusicXML playback and metronome settings, and opening markings in the text layer of a PDF. It converts beat units, so a dotted quarter at 72 plays at 108 quarter notes per minute.

An **≈** marks a rehearsal suggestion. For example, Moderato starts at 108 BPM. With no readable marking the estimate starts at 96 and adjusts for metre and typical note length, favouring the vocal lines. A photo without accessible text uses this estimate. Use the number box to change the speed during playback, then press the label next to it to return to the suggested or detected tempo. Saved scores retain your setting, including in older files. The app uses one tempo throughout the piece.

A small window shows progress as a percentage during preview, scanning, re-scanning, checks and file import. Percentages represent processing stages and pages. Use **Stop** during a long scan, then scan again to reuse the pages already read.

## Original pages and scan review in version 5.23

Open the standalone HTML locally or open index.html in this checkout. The [public site](https://deepspace000.github.io/score-converter/) may run an earlier release.

1. Read a PDF or photo. **Original page** keeps a high-resolution image of each scanned page, including its lyrics, printed directions, handwriting and layout. Photo cleanup and deskewing are applied before the page image is stored. MusicXML and MIDI open in the editable view.
2. Press **Play** to follow the sounding notes in each part's colour. Mute or solo singers under **Parts**. Use **Show detected notes** to see all the noteheads linked to the copy. Click a note to hear it. Switch to **Compare** to see the original and notation at the same passage, or **Editable score** to work on the copy alone.
3. Press **Check scan** to look for possible omissions. It compares the copy's anchors against the initial visual detections and two more readings at different sizes. Orange rings flag unmatched candidates. **Review bars** steps through those bars and ones with uncertain timing. The count includes an opening pickup. Use **Edit** to correct the copy and run **Check scan** again after changes. The check leaves your music alone.
4. Use **Save score** to keep the editable music and page images together in one JSON file. The browser also tries to cache the last score and its pages locally. Browser storage limits and private browsing can prevent recovery. For re-scanning individual bars, keep the source PDF open. Printing in **Original page** prints the images without highlights. Compare and Editable score print the notation.

The checker runs locally. It can miss symbols that all readings missed and may flag a deliberate edit. It cannot verify every pitch, accidental, duration, lyric, expression mark or handwritten note. The copy can reflow, and manually inserted notes have no automatic position on the page. Existing note positions stay attached when you change pitch or rhythm. The image preserves the original markings even when the playback engine cannot interpret them.

## Choral rehearsal in version 5.22

For the most accurate import, use MusicXML or MXL when available. The reader follows each part, staff, chord and independent voice, including pickups, ties, lyrics and changes of metre. MIDI files now keep pitched tracks, channels, chords and timed lyrics. Opening a MusicXML or MIDI score replaces the current arrangement. Use **Save score** first if you want to keep your edits.

1. For a PDF or photo, try **Layout → Auto** first. For four separate vocal staves, choose **SATB** or **SATB + piano** if the scanner guesses incorrectly. These choices read the third treble staff an octave lower. For a duet or other combination, use **Voices + piano** or **Voices only**. The piano options assume the two bottom staves are the accompaniment.
2. For a condensed hymn, choose **S/A + T/B** with or without piano. Each shared staff becomes two editable parts. When there is just one stem the higher pitch goes to the upper part and a single pitch is treated as unison. Check divisi, crossings and passages with one section silent.
3. Choose your **Part**, open **Parts** and press **My part**, **My part + piano**, **Without me** or **Everyone**. These shortcuts change mute and solo, leaving the levels and sounds intact. You can rename the active part here too.
4. Select a note and use **Edit lyric** to correct its syllable. Put a hyphen at the end of a continuing word and separate verses with a vertical bar. Undo and Save score include the correction.

A scan is an editable first pass. Dense chords, faint photos, unusual clefs and missing staves can still cause errors. Lyrics need a PDF text layer or an encoded score. The choir sounds use synthesised vowels. MIDI is quantised to a 32nd-note grid and skips percussion. MusicXML grace notes are skipped and reported. Playback uses a single adjustable tempo.

## What it does

- **Open a score**: a PDF or a picture of printed music, or a MusicXML (also compressed .mxl), MIDI or saved score file. A **zip file** of any of these opens too: its pictures become the pages of one score, in name order, read as they are or tidied first; with several things inside, a list asks which to open. Press **Open score** or drop the file on the page. Read every page, one page, or chosen pages (for example 5-6). Time signatures from 1 to 16 over 2, 4, 8, 16 or 32 are read from the page, and any time from 1 to 32 over 1, 2, 4, 8, 16 or 32 can be set by hand under **Edit**.
- **Photos**: press **Photo** to take in photos of printed music (from the camera or your pictures). Each one opens on a tidy-up page first: turn it, drag the four corners onto the corners of the music so the staves run straight, and even out the light. A PDF still reads more accurately than a photo.
- **Play it**: every part together, with mute, solo, volume, pan and sound for each part. Start from any bar. The score follows the music.
- **Loop and count-in**: press **Loop** and the bars in the two boxes (or the chosen bookmark) are played round and round, with a bar or two of clicks before each time. The count-in also works without the loop.
- **Bookmarks**: press **+ Bookmark** (the pointer becomes a book), click the bar where a passage starts, then the bar where it ends. The bookmark appears above the score and its bars are shaded. Press it to play the passage; press **Loop** to go round it, with the count-in you choose. Bookmarks are saved with the score. Key M while the music plays marks the bar that is playing.
- **Change the tempo** with the number box beside Play.
- **Change the notes**: drag a note up or down on the staff, or click it and use the arrow keys or the buttons under **Edit** to change its pitch or rhythm, delete it, or add notes and rests. Key, time signature and title can be changed too.
- **Careful scan (slower)**: tick this on the scan page for a slower, more accurate reading. Every bar that does not add up is read again in nine different ways, and the reading most of them agree on is kept. It adds a few seconds for each doubtful bar. **Undo re-scan** puts the first reading back.
- **Note names and sol-fa**: under **Edit**, tick **Note names under the notes** or **Sol-fa under the notes** (or both). They are drawn below the staff and print with the score. Sol-fa is movable do: do is the home note of the major key.
- **Phones and tablets**: on a small screen the toolbar is short, with the less used controls behind **More**. The screen stays on while music plays or a scan runs, and a **Stop careful scan** button takes the place of the Esc key.
- **Re-scan bars**: if some bars came out wrong, type their numbers under **Edit** (or click a note in the bar) and press **Re-scan from the page**. The bar is cut out of the printed page and read again. Each further press reads it a different way (on its own, larger, smaller, with the bars either side, each staff by itself, with the print made heavier or lighter) and shows the next reading you have not seen yet. **Undo re-scan** goes back one press at a time.
- **Transpose**: the score and the sound together, the score only, or the sound only.
- **Choose the sounds**: pianos, harpsichord, clavier (clavichord and fortepiano), harps, classical guitar, choir, flute, recorder, oboe, clarinet, bassoon, strings, and C64 and chiptune sounds, for each part.
- **Save it**: **Save score** keeps everything in one file to open again later. Export as MIDI (every part, the piano only, or the parts you tick), MusicXML or PDF.

The reader handles scores with several staves, piano parts with chords and two voices, lyrics, slurs, ties, dynamics, hairpins and tempo words. Everything runs in the browser; nothing is uploaded.

## Keys

| Key | Does |
| --- | --- |
| Space | Play / stop |
| Left / right arrow | Previous / next note |
| Up / down arrow | Selected note up / down a step in the key (with Shift: a semitone) |
| 1 to 6 | Rhythm: breve, semibreve, minim, crotchet, quaver, semiquaver |
| . | Dot |
| A to G | Add a note |
| R | Add a rest |
| M | Bookmark the bar that is playing |
| Delete | Delete the selected note |
| Ctrl+Z | Undo |

## Local use and checks

Open index.html with player.js, tempo.js, paper.js, import.js, omr.js, vexflow.js and lib in their original locations. The standalone HTML includes the same dependencies. Neither version needs a server.

The browser test uses Chrome, Node and playwright-core. Extract the practice scores ZIP into a folder named examples. Run the following commands in a development checkout.

```sh
npm install --no-save --no-package-lock playwright-core
node tests/choral.cjs examples
node tests/player.cjs index.html "examples/Root - There is Music in the Air.pdf" rehearsal.html
```

The checks cover tempo recognition, live tempo adjustments, progress percentages, real audio output from the Web Audio graph, rehearsal controls, edits, score persistence, MIDI and MusicXML round trips, a narrow viewport, print styles and PDF recognition. The test compares the four scanned parts of [Caligaverunt](https://www.mutopiaproject.org/ftp/NaujalisJ/O7/naujalis-caligaverunt/) to that edition's MIDI and checks the vocal entrances after the piano introduction in [There's Music in the Air](https://www.mutopiaproject.org/ftp/RootGF/MusAirCh/). The test also removes a high piano note from the copy and checks that the visual comparison finds its position on the original. MusicXML examples come from [OpenScore Lieder](https://github.com/OpenScore/Lieder) and [music21](https://github.com/cuthbertLab/music21/blob/master/music21/corpus/bach/bwv269.mxl).
