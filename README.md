# RT Nagar duplex

Release-4a candidate, based on live revision H; publication requires final review.
The reviewed Indian floor-four rooms, furnishings and interactions are integrated.
Earlier releases and the public site remain unchanged until approval.

[Explore the walkthrough](https://mosiddotam.github.io/rt-nagar-duplex/).

A furnished interactive concept of a two-level duplex, its private stair and
terrace. This is not a surveyed or sanctioned design, construction instructions
or safety instructions. Structural, accessibility, local-authority and fire
review are required. The gazebo fire is visual only, not a safe-use proposal.

## Release 4a

Floor four has fourteen native room/shell packs, matched furniture and moving
parts, shared compressed daylight, and soft exterior moonlight. Balcony, utility
and stair headers use their own layout names. Native teak rails replace the
old generated glass guards; stair materials share the Landing reflection.
The original floor layout, wardrobe/door safety stops, seated gaze and movie
controls are retained. Fine stair-contact and bedroom-corner shadows are
deferred to the next bake.

## Retained revision H

Floor 5 has an enlarged Home theater entered only from the terrace, one Arrival
landing instead of the old upper hall and lobby, and retained indoor access to
the bedroom and bathroom. The BBQ is against the south terrace fence, with its
east end against the theater wall. Its lid opens clear of the continuous railing.
Heat, smoke and equipment clearances beside the railing and glass require
professional review; the BBQ remains unlit.

The paintings and complete movie are retained. Other floor-five rooms retain
their accepted lighting; only its shell was selectively rebaked for the stair
join. Wine glasses use transparent normal blending rather than scene-wide
transmission rendering.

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

Twelve Islamic-art textures use Cleveland Museum of Art Open Access scans,
CC0 1.0, including manuscript illumination and Arabic/Persian calligraphy.
See [titles and museum sources](versions/guided/indian-pack/textures/paintings.json) and
[artwork sources and modifications](versions/guided/assets/wall-art-credits.json).
The same files feed the native wall pictures and TV slideshow. The retained
upper-bedroom frame uses a matching pixel-only atlas update. Teak/brass frames,
ivory mounts, dimensions and placement are unchanged; no geometry or bake was
changed for this picture swap.

House, furnishings, quartz texture and interactive effects: original project
work. Suited visitor and recorded human motion: Microsoft Rocketbox,
**Business Male 05**, [MIT licence](versions/guided/assets/ROCKETBOX-LICENSE.md). The shirt is
recoloured pale blue; the entire character is uniformly scaled to approximately
1.778 m. Recorded walk/run playback follows actual ground speed, with limited
foot correction at stairs and thresholds. Selected wood, parquet and tile textures: Poly Haven, CC0;
see [surface credits](versions/guided/assets/surfaces/credits.json).

Three.js: MIT, [full licence](versions/guided/vendor/THREE-LICENSE.txt).
three-mesh-bvh: MIT, [full licence](versions/guided/vendor/three-mesh-bvh/LICENSE).
Draco decoder: Apache-2.0, [licence](versions/guided/vendor/draco/LICENSE.txt).
Additional bundled library notices remain in their original files.
No example author's assets or code are included.

Furniture and reflections are simplified; reference parity is not claimed.
Bathroom mirrors retain 512-pixel live images, refreshed every fourth rendered
frame to keep navigation responsive while showing the visitor.
This public copy contains only the standalone runtime, not original drawings,
reference images, private project history or review evidence.
