# RT Nagar duplex

[Explore the walkthrough](https://mosiddotam.github.io/rt-nagar-duplex/).

A furnished interactive concept of a two-level duplex, its private stair and
terrace. This is not a surveyed or sanctioned design, construction instructions
or safety instructions. Structural, accessibility, local-authority and fire
review are required. The gazebo fire is visual only, not a safe-use proposal.

## Revision H

Floor 5 has an enlarged Home theater entered only from the terrace, one Arrival
landing instead of the old upper hall and lobby, and retained indoor access to
the bedroom and bathroom. The BBQ is against the south terrace fence, with its
east end against the theater wall. Its lid opens clear of the continuous railing.
Heat, smoke and equipment clearances beside the railing and glass require
professional review; the BBQ remains unlit.

The six paintings and complete movie are retained. Floor-4 geometry is unchanged.
Seven lower-floor lighting packs deliberately retain the accepted lighting until
the forthcoming interior redesign. Room-color antialiasing now avoids untinted
corner streaks, and wine glasses use transparent normal blending rather than
scene-wide transmission rendering.

## Controls

Choose **Step inside**, then use WASD to walk, **Shift** to run and **Space** to
jump where headroom permits. All four **arrow keys** turn or tilt the camera;
Up/Down do not walk. Drag to look, or click the scene once for mouse look and
press **Esc** to release it. **E** or **Enter** interacts, **F** sits or stands,
**V** switches cameras, and **Tab** opens the menu. The menu includes
room shortcuts, lighting, sound, mouse speed and a photo button. Touch controls
are also available. A modern WebGL2-capable browser is required; the first visit
downloads substantial 3D assets. The welcome screen uses compact lightmaps;
full-resolution lighting starts downloading only after **Step inside**.

Approach a seat from its open side. **F** walks to a clear front point, turns and
sits; standing returns to that front point, never through the furniture back.
Pull dining chairs with **E** from outside their moving sweep before sitting.
Board the swing only when stopped. **F** while swinging stops it before standing.
The rise uses the recorded sitting motion in reverse, with continuous pelvis
placement and ground-aware foot correction.

In the Home theater, **E** takes the remote and starts or stops the movie;
**P** pauses or resumes it. The ceiling screen lowers before the film starts.
The movie is downloaded only when switched on. Enable **Sound** in the menu
to hear it.

## Credits

Home theater movie: **Big Buck Bunny**, (c) copyright 2008,
Blender Foundation / www.bigbuckbunny.org,
[Creative Commons Attribution 3.0](https://creativecommons.org/licenses/by/3.0/).
Re-encoded to 720p; content unchanged, including the film's end credits.

Six wall-mounted paintings use Cleveland Museum of Art Open Access scans, CC0:
Green Parrot, Royal Elephant Ramkali, Prince on a Blue Horse, Brahminy Ducks,
Falcon on a Perch, and Vase with Flowers. See
[artwork sources and modifications](assets/wall-art-credits.json).
The teak/brass frames, ivory mounts and placement are original project work.
The pictures are separate from room meshes; their contact shadows are rebaked
into the affected rooms. These paintings are retained from the previous release.

House, furnishings, quartz texture and interactive effects: original project
work. Suited visitor and recorded human motion: Microsoft Rocketbox,
**Business Male 05**, [MIT licence](assets/ROCKETBOX-LICENSE.md). The shirt is
recoloured pale blue; the entire character is uniformly scaled to approximately
1.778 m. Recorded walk/run playback follows actual ground speed, with limited
foot correction at stairs and thresholds. Selected wood, parquet and tile textures: Poly Haven, CC0;
see [surface credits](assets/surfaces/credits.json).

Three.js: MIT, [full licence](vendor/THREE-LICENSE.txt).
Draco decoder: Apache-2.0, [licence](vendor/draco/LICENSE.txt).
Additional bundled library notices remain in their original files.
No example author's assets or code are included.

Furniture and reflections are simplified; reference parity is not claimed.
Bathroom mirrors retain 512-pixel live images, refreshed every fourth rendered
frame to keep navigation responsive while showing the visitor.
This public copy contains only the standalone runtime, not original drawings,
reference images, private project history or review evidence.
