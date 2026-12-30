import {placeTypicalRoomModel} from "./stage3/app-rooms.mjs";
import {typicalLightWeights} from "./stage3/typical-packs.mjs";

const typicalLightmapReleases=new WeakMap();
function presetLightWeights(preset,fire,definition,disabled=false,shade=0){
  return typicalLightWeights(duplexLightWeights,preset,fire,definition,disabled,shade);
}
function ownTypicalResource(definition,resource,release){
  roomModels.get(definition.id)?.resources?.own(resource,release);
  return resource;
}
function ownTypicalLightmap(definition,texture){
  if(!roomModels.get(definition.id)?.resources)return texture;
  let released=false;
  const release=()=>{
    if(released)return;
    released=true;texture.image?.close();texture.image=null;texture.dispose();
  };
  typicalLightmapReleases.set(texture,release);
  return ownTypicalResource(definition,texture,release);
}
import {createOutside} from "./outside.mjs";
import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {DRACOLoader} from "three/addons/loaders/DRACOLoader.js";
import {Reflector} from "three/addons/objects/Reflector.js";
import {MeshBVH,acceleratedRaycast} from "./vendor/three-mesh-bvh/index.module.js";
import {createFlames} from "./flames.mjs";
import {addFloors,move,blocked,circleRect,interactionCollision,stairHeight,EYE_HEIGHT} from "./physics.mjs";
import {twoBoneKnee} from "./ik.mjs";
import {roomMirror,trimMirrorBackings} from "./mirror.mjs";
import {loadWallArt} from "./wall-art.mjs";
import {lowerFacingCeilings,moveHingePivot} from "./scene-repairs.mjs";
import {heldLook,lookDelta,jumpStep,placeName,placeLabel,runs,WALK_SPEED,RUN_SPEED,STAIR_SPEED,STAIR_RUN_SPEED} from "./navigation.mjs";
import {RecordedMotion} from "./motion.mjs";
import {SeatedGaze} from "./gaze.mjs";
import {seatFrame,seatApproach,seatedFootTarget} from "./seating.mjs";
import {createTheater,LAYOUTS} from "./theater/theater.mjs";
import {createCore,CORE_PLACES} from "./stage3/core.mjs";
import {createStreet,STREET_PLACES,STREET_START} from "./street.mjs";
import {HINGE,LEAF,OPEN} from "./street-gate.mjs";
import {floorOf,floorZ} from "./storeys.mjs";
import {createFloorMoves} from "./stage3/floor-moves.mjs";
import {createNeighbourStreaming} from "./stage3/neighbour-streaming.mjs";
let createNeighbours;
import {createSharedTextures} from "./stage3/shared-textures.mjs";
import {createAtlasBatch,createAtlasQueue,createTransientAtlas} from "./stage3/transient-atlas.mjs";
import {pageLifecycle} from "./finished/page-lifecycle.mjs";
import {nextRoomReflection} from "./stage3/reflection-priority.mjs";
import {createIndianMaterials,presetLightWeights as duplexLightWeights,presetDayCeiling,presetLampCeiling,openNeighbours,daylightScale,moonlitRoom,DAYLIGHT_GLSL} from "./indian-lighting.mjs";
import {loadIndianParts,createIndianInteractions} from "./indian-interactions.mjs";
import {IndianPack} from "./indian-pack/indian-pack.mjs";
import {cachedRoomLoad,retryRoomAsset,createFrameQueue} from "./room-loading.mjs";
import {createPeopleField} from "./people-lighting.mjs";
import {renderCubeFace} from "./reflections.mjs";
import {createCubeCleaner} from "./finished/clean-cube.mjs";
import {PEOPLE,createFamily} from "./family.mjs";
import {createWatchman} from "./watchman.mjs";

// BEGIN release asset revisions
const RELEASE_ASSET_HASHES=Object.freeze({
  "assets/F4-Bath-2-day.png": "0cbb1d5651569cdaab8a728c0a394a2fc67912b1836eab642eb6b93a9ce517a6",
  "assets/F4-Bed-2-day.png": "b9970a296583179ced8b68e806994d87e04e69a9f2ad9083f873bdc930e96aee",
  "assets/F4-Bed-3-day.png": "b361691e7ccd726edd7548a743655c75aa66347a3c5013cf8dc88b8beeb64494",
  "assets/F4-Common-WC-day.png": "7d285c92a16aac07c690f900054f768f903323ddff5260ca5827eed9c45b6e5e",
  "assets/F4-Dining-day.png": "14b76e592239ce1b84a5a8b3feec399c52a18c5839ff00216ee16ba43c05323c",
  "assets/F4-Dining-fire.png": "8c5f11149d57cf38ee7244c2d8f056e32c9f2485877b412e692b831d19d08cfc",
  "assets/F4-Dining-lower.png": "6c34b3ba8f9b3d4e963a1963f8b5f9f42acdb4ed083ffd8265327027848903ad",
  "assets/F4-Dining-upper.png": "ead5d0f5d3a33a9bb9d5ca924abdbc480608203b6767bd6255708baa104c8982",
  "assets/F4-Hall-day.png": "686bbc917b22e62e620968075d0b630c08b9d7c54c7d1874e8d94ce0beead1c9",
  "assets/F4-Hall-fire.png": "408ecf5a84dbd55b327d314e6c04305fde3c339b89b440e4a8fd147f4dad71d1",
  "assets/F4-Hall-lower.png": "f29dc9599177922d97010cb8590cbd298d656da1fe446a4f0aef90e588cbfd69",
  "assets/F4-Hall-upper.png": "bccd98a885646f8499190012860bf8abfed42fb7833d96c0caf27e7db3626666",
  "assets/F4-Kitchen-day.png": "189832bfd823e52c7d087fd4dbc816caf08aa4834f9fff68ffb715bc4a5ff45a",
  "assets/F4-Kitchen-fire.png": "408ecf5a84dbd55b327d314e6c04305fde3c339b89b440e4a8fd147f4dad71d1",
  "assets/F4-Kitchen-lower.png": "1188980c6f6267650708668d22817b88aefc6fb37b454de302aeeb8cad1d65cf",
  "assets/F4-Kitchen-upper.png": "ed715ebedea3d0b5d12af677294224ebba56fb3f0bee7318ad422f8fefd913e7",
  "assets/F4-Landing-day.png": "ff278073d5472c433fa15732de0a192d2a641fbf3fbafad4b795ffe216f2a708",
  "assets/F4-Landing-fire.png": "9c0bcbedd74aeb2de3c67c646b823597268380db20e7af03616e453cc7ebfc5b",
  "assets/F4-Landing-lower.png": "29bac685b65307ef9b83a9d656d58845dc376b7286b0f6a76e73660d656c0863",
  "assets/F4-Landing-upper.png": "3d422497fb6c96a5b07bd6da6bc2cd174b12bc97fdf5491b48c241bed31a66cc",
  "assets/F4-Living-day.png": "6befba539b594c1e70788a0d0b22ce03df1ca3d14c568c43cb07a30495aa926e",
  "assets/F4-Living-fire.png": "8c5f11149d57cf38ee7244c2d8f056e32c9f2485877b412e692b831d19d08cfc",
  "assets/F4-Living-lower.png": "d7d87ba6aab91586cb9f7a65a877336bfe1cad5d8639228c17b5b75424c1edb8",
  "assets/F4-Living-upper.png": "44548a8a5f17081c12cb69c9400c69fe0e93ad937bb6ca1a38551eecfc93006e",
  "assets/F4-Master-bath-day.png": "b187875ba6c728754f4dd184e93dd6639c29571ccbd3fa6d3782eec5cea45e14",
  "assets/F4-Master-bed-day.png": "5b5639b6cfaf03f7e51d9305bd5192ca7c89c3a900690e2ee4f9679efb66628b",
  "assets/F4-Open-lounge-day.png": "03e96208c35131e1cdea6ef2829533f8f97e7cff8e16519288a5ad18c847e89b",
  "assets/F4-Open-lounge-fire.png": "408ecf5a84dbd55b327d314e6c04305fde3c339b89b440e4a8fd147f4dad71d1",
  "assets/F4-Open-lounge-lower.png": "d461ba5f23a567abb4aa9a4a71d09867ab857cdc6a8eb42cef396577d266557a",
  "assets/F4-Open-lounge-upper.png": "8e296e09ccc235bf8610a16e962c56bf801a6168949703cdd28d7a5cf35eabf9",
  "assets/F4-shell-day.png": "2e4b0262af7d42a58dccb1523f4791c152581b4ac9d14ddee480b4bda0fbc93a",
  "assets/F4-shell-fire.png": "1ef18590ca94b76a2c62b21044258f668867799bb019a52279506b7377a99112",
  "assets/F4-shell-lower.png": "1ca84d528ce33defb541602b230fe0fd3b28aa52560f14a57c3c247fec9c9aeb",
  "assets/F4-shell-upper.png": "de6123e019bcff57f0b7e2404b61d90186e99675e77c88cb7eeb3ca2d9119006",
  "assets/F5-Arrival-landing-day.png": "74ff615f7deb94607bf5431b5d8c1196687146e5fcbca5f0878e343032739247",
  "assets/F5-Arrival-landing-fire.png": "f6ae0c10851ca38180de28232792a2f46b6acc894dd9ec5bbefca1e12f02aeb3",
  "assets/F5-Arrival-landing-lower.png": "650c9eded4563d0ca8c7326c4e1419ccf44198d8b96e8e3187a39084a9fcd3f6",
  "assets/F5-Arrival-landing-upper.png": "b16d5a06c80f5570b50419d2f7e7246addd4d6f4cee1fcd936b11bb25c50df1c",
  "assets/F5-Bathroom-day.png": "eb5eee6f2df0637cb3f7ab96925979f0e53b67ea0fa6898e879121e0a68d6021",
  "assets/F5-Home-theater-day.png": "9d00e10b9a7b20270af5c66be0cc6ab98dfeaddec6ea8f9aca129b3944f08658",
  "assets/F5-Home-theater-upper.png": "5b7dc5cceda5bc3ed35303169b8b393348ddb8432e582529b30c7cb7d17cb4d9",
  "assets/F5-Upper-bedroom-day.png": "39070e5e3371477f2d76bff8710536ac59d1c7cc9b840025e3a504e831c502f6",
  "assets/F5-shell-day.png": "8e894f8b5bb98bb1efb75518506d5627fff0440bd951bb2e709feb6bb026db32",
  "assets/F5-shell-fire.png": "b4291bb0715d513352779710e08c194b287f19b5deed36f67ed30133bd1da0b4",
  "assets/F5-shell-lower.png": "cbc9187bbf0ef914b8b8cf8a4f243b6762976e735562d576ce65ca8203e79738",
  "assets/F5-shell-upper.png": "a125513da576e0c2b233e536effb398843ad466f28ade4871aee8eaa4738d937",
  "assets/family/daughter.glb": "e0bc6d82ec4bad3c5dc0513e61ff424d761d958e13644481210915a73f10d41f",
  "assets/family/detail/daughter-hair-83852e79.webp": "83852e793d231672354d649dfb4eae5e690f5eb3186fb6b75ddd34eceb86d49f",
  "assets/family/detail/daughter-hair-n-ccd2e3cf.webp": "ccd2e3cfd9decd58976ff072ecceb345b61000f86afe868f2db08abb6b854575",
  "assets/family/detail/daughter-head-a38f70cf.webp": "a38f70cff07617e0beb04ee1814664f4f56232bb5263affbff21850603718e65",
  "assets/family/detail/daughter-head-n-3b957227.webp": "3b957227c1e07509f61109bb64726a1458eb3be84e7093fb82f7a0c5297230d8",
  "assets/family/detail/daughter-kurti-236a89b2.webp": "236a89b2bfbeacce8e2e841171bf7738f83d89fccd58332fcc2413a7d98da64e",
  "assets/family/detail/daughter.json": "600452231618671a2dd28bc5b7d08de39a1f96a8013bd60acfbdc80f7231ce15",
  "assets/family/detail/mother-hair-m-48e6cd33.webp": "48e6cd332ae3a93d74680465015004ea317cdfdaf331d57d58c333307b1ab578",
  "assets/family/detail/mother-hair-m-n-2c3223c5.webp": "2c3223c5ea62a7461998550c896f909933232835d50c1c89231a6278f06aaacc",
  "assets/family/detail/mother-head-a247491e.webp": "a247491e5f9566523f45992563b0a2c7c46cfb671f93d444cae3d0f210b7f999",
  "assets/family/detail/mother-head-n-5b605d85.webp": "5b605d8557fa7fb710ea360e2f8cce12fcee2cdb51aeb73a685455269c45033d",
  "assets/family/detail/mother-kameez-80cd8715.webp": "80cd8715ceb04112b571a5ad0bf0f85f30dd13db0d81d249e4c22e893ab045dd",
  "assets/family/detail/mother.json": "ba387bc2756c8b38533875ace0aa09abfd59b475644d5e9aceda3aaa91d5dbbc",
  "assets/family/detail/son-hair-s-512106ef.webp": "512106ef6866f76f7a032a8dc179b3b2cfe13725335f9d3fd649bf27399412f3",
  "assets/family/detail/son-hair-s-n-3701fc09.webp": "3701fc09facb3a07464aeabdfcd9e0748597789981fb8e44513a798458c4e546",
  "assets/family/detail/son-head-0158ce0e.webp": "0158ce0e0f8763c3404b4e78b598549eb63b19bf18a528ddbd78806ee0f83ce8",
  "assets/family/detail/son-head-n-60683821.webp": "606838218e580918a971a0e8647a0f544cbf4325bed33fb55e4eedffbad6541c",
  "assets/family/detail/son-kurta-060a6be8.webp": "060a6be85352ebf5d7b57cb2a4bb3acf48310f55cff827b0b3613159486b11eb",
  "assets/family/detail/son.json": "25a9dfd50f9fcc6eb04b4dce608ecb562540280d602ef4db1da5c66eab180b21",
  "assets/family/mother.glb": "a104febabb1668c9e8d48394da27817e170690fe3f184f4d4f6e0f20303b3e9c",
  "assets/family/son.glb": "b59396449647af853da5c60a279029a98dbef4ac839654b431c0e0ffce72edd8",
  "assets/indian-parts.json": "238a11196b749958bcf482f2c12eea5cfac05ccf5337cffb70b8a865b78f2c25",
  "assets/metadata.json": "94b9246d546b259c11cab15ccbf4fd3fce4935cd3bfdf967a9b9030f9aa38440",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-day-band.jpg": "afcb7392dcd724c0872a8b0e9983a505eaf9e0d3c4109452b1ae81c70c56310d",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-day-top.jpg": "d99d4b65b3382203106d6f4fef17949245bd167e6cdaf26b721757016d365594",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-evening-band.jpg": "30f92070783b85f9f3da3adc418f13a2f9c3c454df7989580aff1ad9d9bb2998",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-evening-top.jpg": "ada3106fe0f30216460a4c9948f7b9e03cde17b446c96692b1c60318140b75c2",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-leaves-shape.jpg": "4010b809bce1bc93f07535c701be9a65f899d16ae0c8a58531f298332db836c1",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-leaves.jpg": "cdda37b2db9e6cf93a0201aaf8d34ebe4408266c8183241a40083b10a3a80863",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-light-day.jpg": "294754c5a6862ee640e0ab692da4f7870d2a4ad22cf725e1284f8e939842c28f",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-light-night.jpg": "c92d0791a0498731c40dc8a72afd95447fd45b416ac3c9a913698c4001405092",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-night-band.jpg": "8ec79a699ff1ba8c40e1f2c6439e7a1e74dd9bec2cfa590b7656824309f41854",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-night-top.jpg": "f338e5a2c82957aeee1e45494dce09a036cd159f224e590aeb619aeb9f1efa92",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-surfaces.jpg": "cf1a3755541f1330d4bc99ccbca39ec73866b6f0157211a46bdcea3bdd676faf",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-windows-glass.jpg": "9fbf77b77258de9839fb4dd4f80abbdbf46c143223e88d31ff67375fd8adc112",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-windows-lit.jpg": "18942485bcfba3bbf798f753f05cf6b02017c670ab88da7641e2fe722e684966",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside-windows.jpg": "dc96b9446a091cff55f0f44e97d7466e070f681c0ddb574d2fa3e4f03088b55b",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside.glb": "0ca435b7b584614e14f38f46945cd2a4089833908796a9aa9d674eb248ab8965",
  "assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/outside.json": "a5559649a587af5269520c53b1ebd93f3a980f440f2dc2a106d53a9818c8024c",
  "assets/people-probes.json": "440a6989aa6933cd217f16d19e24226ff42120d889d69aa174d18747f976f808",
  "assets/previews/F4-Bath-2-day.png": "ae443daf37c07137969389bf308539d2a9996e403e547853f51134eb64414854",
  "assets/previews/F4-Bed-2-day.png": "a0263cbfa2c751aa12cc6079e9096dce32102fa1230ca5fa360db9cf1434d1f3",
  "assets/previews/F4-Bed-3-day.png": "930aee159550da30f187ab711254ba44d233d962b3af2c3e207d85f07a0750b8",
  "assets/previews/F4-Common-WC-day.png": "9259ad4d6666c83a04a0dc361bb412b306e44ada1efe714def21716825760d1a",
  "assets/previews/F4-Dining-day-entry.png": "bd2b9d623a8ad82b047216a8c41c68a5d9e6424df6e1392597cf8606df3b47b4",
  "assets/previews/F4-Dining-day.png": "e45caaf59f38a69df827b9ce3b4ee4d228490524e206e9402e323477d933968b",
  "assets/previews/F4-Dining-fire.png": "a37162d1ad434720de04ea1774d259f618b361ce58b5e20b489d88cfe26ca274",
  "assets/previews/F4-Dining-lower-entry.png": "df98f806db4fa9e42579108d54cf18d1558896e06e9a0cf73856f404af6bc6fe",
  "assets/previews/F4-Dining-lower.png": "83be9ea1a2fa9f911c7227690883e5619e29e9ca5a9b5916de638eccd696db35",
  "assets/previews/F4-Dining-upper-entry.png": "697c2c6480a47aada699884c80ace5a836dd1924b8fc8695a488fb418ddcdd6b",
  "assets/previews/F4-Dining-upper.png": "4306c4241bf3ec455147361a898107d888fb7073f2356de83368472f8b3e2f8c",
  "assets/previews/F4-Hall-day.png": "0530bd7a2657f6b60e102f14634d4f029c7d08a413ca0a77104419feb31027e4",
  "assets/previews/F4-Hall-fire.png": "a37162d1ad434720de04ea1774d259f618b361ce58b5e20b489d88cfe26ca274",
  "assets/previews/F4-Hall-lower.png": "dbc35f9aea698730774d54f255e2d15e7c59ac49d764dc2fbe684c014a3aae85",
  "assets/previews/F4-Hall-upper.png": "fbc960a7c97329b4fcce5f3029b23f054eb224c5430e37ee92074c12569fd551",
  "assets/previews/F4-Kitchen-day-entry.png": "fb944f015d335593e432de1a0ecb93978aed47839e639e79b906630e82c6e3da",
  "assets/previews/F4-Kitchen-day.png": "2598247be10bf0724b0c09d1bbb1360a06d9aa68c562ea57611c18436b3c2142",
  "assets/previews/F4-Kitchen-fire-entry.png": "0b7720031cc0c00b8380d291bbae6f9e8e8f304bd051a2fcbeed657728db4a2c",
  "assets/previews/F4-Kitchen-fire.png": "a37162d1ad434720de04ea1774d259f618b361ce58b5e20b489d88cfe26ca274",
  "assets/previews/F4-Kitchen-lower-entry.png": "83f082f5ecb2b8f6d16fa55c804ab0c4a9bfc672c609c452a07be0844c253387",
  "assets/previews/F4-Kitchen-lower.png": "1a845274a56788a945867a986c3b84cc3a46c394c7e7f6cca0d40de6bec1249e",
  "assets/previews/F4-Kitchen-upper-entry.png": "77f6abf21b395e6e35887a42d2f3c42b340c87293746723e7257b10fbbdfdcd5",
  "assets/previews/F4-Kitchen-upper.png": "7a61e85b96a944d6ede34f8f4bfdf11cebb72d3dec638e057eb6c2dfeb22e0a0",
  "assets/previews/F4-Landing-day-entry.png": "c578d2e3033ece0aa34fba107c80ecc499c532c860127c7eb1cbfeaf3a00cc95",
  "assets/previews/F4-Landing-day.png": "a7cd521ebebde7feee7f32bc4382379f8bd029074f95873cf1d05bf7b7de0994",
  "assets/previews/F4-Landing-lower-entry.png": "c9e7e124a99601051982031924a11afcc61ae444344bf5d66db2795d0b8fcb89",
  "assets/previews/F4-Landing-lower.png": "180350c0a874d4c8510873e7cc88c2eb04c849abca2e7a47b199a24feef60d69",
  "assets/previews/F4-Landing-upper-entry.png": "e1b8f39cbcada2ff5c19eb33243cad5a360adff6c3186365b5bf2b048616caa9",
  "assets/previews/F4-Landing-upper.png": "68dc03aa227c3f09b6cc99602c6764b399e9cf9a8b7dc03b187d895c7e61a87f",
  "assets/previews/F4-Living-day-entry.png": "7f853d7dd26e1865cc125b7bed12f26b0344bff317abe264dc8c5a21c0e1c1f6",
  "assets/previews/F4-Living-day.png": "694727ea669899ebe2d551d88c26b8d86d532593056e5cbf07098e9740a5c14e",
  "assets/previews/F4-Living-fire-entry.png": "910aed0fdc568f86578a8b347079f29367dc899d2813b907eebc0b0308fd2acc",
  "assets/previews/F4-Living-fire.png": "a37162d1ad434720de04ea1774d259f618b361ce58b5e20b489d88cfe26ca274",
  "assets/previews/F4-Living-lower-entry.png": "02134c79f5f3c037728f6c704087e67ee1f4de1bd0a8ca239e5d454fc8ef6d8f",
  "assets/previews/F4-Living-lower.png": "bb33975c47f58d6f23b3e9fc1e93b183c205381d8d09bf60918ac1d471ddf415",
  "assets/previews/F4-Living-upper-entry.png": "263a0fccb0b3a0612561bb78ab8360cb219c71bca684ad064f2c55166173c75f",
  "assets/previews/F4-Living-upper.png": "869b59be0f5bd445406545e2f7227ecbd9709a5825d161567156cc5cbeeebd53",
  "assets/previews/F4-Master-bath-day.png": "849a3f5a75a22ef4c5d5ea4eb71263a0f9a1f2fca84e6aeef22accdbc720eecd",
  "assets/previews/F4-Master-bed-day.png": "c04ef4af21ec213b77e7a5b892fb6829c558f647c6604ba622c73d2f77e6bc0d",
  "assets/previews/F4-Open-lounge-day.png": "59d163b833a7129aab796f25624ec13a37cf01ffb4c7a67da5d584da03a9c72e",
  "assets/previews/F4-Open-lounge-fire.png": "94fd925952b9fbe04b30fc2d54ac32ac990e40977a55a3662376c6994514b338",
  "assets/previews/F4-Open-lounge-lower.png": "0698a34dc702b05a4199e53145284d817304e6e8412da58c287dbede7631d659",
  "assets/previews/F4-Open-lounge-upper.png": "26b8f3673dcef7affe2e7a5d6a04b776a40748abb12e7622c32f09b15c591067",
  "assets/previews/F4-shell-day-entry.png": "dccb67787d69addc202db55894c0d7bbda9ebe4a1d541131f47e575c557aeaf4",
  "assets/previews/F4-shell-day.png": "8c5ca91b7e52bcf787477dd1e6106e787d191da4c16ba03705bb6163c01ed030",
  "assets/previews/F4-shell-fire-entry.png": "0b7720031cc0c00b8380d291bbae6f9e8e8f304bd051a2fcbeed657728db4a2c",
  "assets/previews/F4-shell-fire.png": "94fd925952b9fbe04b30fc2d54ac32ac990e40977a55a3662376c6994514b338",
  "assets/previews/F4-shell-lower-entry.png": "9ff44344f596067d9669c2c0c869b2289ff5176a6d9df29b4430b86d4c32c2bd",
  "assets/previews/F4-shell-lower.png": "1c4e266b2ba569d35d4e2dffc4f6d725118a4b9528fd06c5686570216d76c5d1",
  "assets/previews/F4-shell-upper-entry.png": "de050e0c8fe418a712b604f12d58e00dc70f7955b784ed255bcff3c9b30748eb",
  "assets/previews/F4-shell-upper.png": "b8251a21be52a8474a0eaa84dc9106ad5d51350f3c34091b1a71fd9fdb441f50",
  "assets/previews/F5-Arrival-landing-day.png": "0ef2b59c762b32e81e51e0e7396ea5718466a9448106648bc1f5fe45de6671f7",
  "assets/previews/F5-Arrival-landing-fire.png": "b996d3b70fb591baa6cc245a0f797f19e6ed7323f7617c29139060f8042f818a",
  "assets/previews/F5-Arrival-landing-lower.png": "ed7a386b00da02fb81b58d3065a07f28f53b0e9261387105ffc15c5e1b300c87",
  "assets/previews/F5-Arrival-landing-upper.png": "162b29a4820e995947436ddb6b58ebf3fb7e9a9a2ed2db87dc2eb930d07798bd",
  "assets/previews/F5-Bathroom-day.png": "c6ca2c921356e126630cd9501ceb540d120ce59ab062b0a320b27929c6dc41f4",
  "assets/previews/F5-Home-theater-day.png": "f695fd1864890100b8ca88cd890d4e4c9d4672d926f30116e0789669806dd0da",
  "assets/previews/F5-Home-theater-upper.png": "eb3653ba0adecd7f7156ce21d16657fc0c34c31b0a31da40e4c0cbfe41e819af",
  "assets/previews/F5-Upper-bedroom-day.png": "60fcf2fcd05812bf9a8eccd2b0d488baa7c9d65139e0a01dace2eb88b86a5c3f",
  "assets/previews/F5-shell-day.png": "e74fedc1c702f327678550cd10db652b1215bc557124f9b0018dbc3d6911d44b",
  "assets/previews/F5-shell-fire.png": "1b3f6758feea21edf87dc2c07c82b91232c2a90ced7254b62f534c997bb7e06e",
  "assets/previews/F5-shell-lower.png": "99701394e698f87b56032129e5986dcdaff0352340f895cefe5835bf48e3bde0",
  "assets/previews/F5-shell-upper.png": "86b3f51a6c9f8953ef5c6ec9bcfd4c8dbe218e8c401429e03d6c556e2bd45d51",
  "assets/previews/terrace-day.png": "8f574e93f0eb055240c9b844df703ce28f6fa517b4da79e9a9eba995ebd63c44",
  "assets/previews/terrace-fire.png": "b45890952c96ec4526241f8b59c46af596406f8bdfd645c47237ec3110aff05d",
  "assets/previews/terrace-lower.png": "50ea17d4ccbe598f0b36561c21625e380367988d93bfdf35d791d165e439c332",
  "assets/previews/terrace-upper.png": "eea89f0083a7a7095778d569e5f867002b9953e6184fd476197b3bff4da5a473",
  "assets/terrace-day.png": "89d2a73256343f79757eedaa6dcdc3306da8ef9f52d5864b3a74d1a58c93f4f1",
  "assets/terrace-fire.png": "caef840d5b030368dd5f2c7311181e043924b17bf1de5022ade24c88f3d3e2b8",
  "assets/terrace-lower.png": "d6b55e335cc9870f0a3c2f051fbcfe4a38ce0673628462c179bdde929c34609e",
  "assets/terrace-upper.png": "b629e864bdb78c68fffdf228e7d1865aea06cd922eefff7812508efb2e763647",
  "assets/visitor.glb": "189d34b91b6d9029beb8ff54c55eeb5023a797d7d03bf051c5df304d86ea5691",
  "typical/indian-pack/rooms/T-Master-bed-shell.glb": "0bfd5922541b5e54cf5170cc2e44a3cb9821beabd912823857a29b4bce598cbe",
  "typical/indian-pack/rooms/T-Master-bed-indian.glb": "0e821b252cb6699470eafb8a05504f208a739491bf8e8f48334f0a8b28e27af6",
  "assets/T-Master-bed-day.png": "ed067ce397c61ddbeb24cfbf409299d36662f6dd9bf46281ff5768d13c7fb8d0",
  "assets/previews/T-Master-bed-day.png": "d006e498f4c9c0b7e97070bea12c9567ab1b2890194509021f79a5e0e91588ae",
  "assets/T-Master-bed-lower.png": "736b7363082426105352d23b1d8bb2fc608b41ea2d3f3af1412c16d8ecdda9fa",
  "assets/previews/T-Master-bed-lower.png": "7e79d91bc606f43788d91fef886e32a6d8e971c3d04de1bfedc9d9a166922eb6",
  "typical/indian-pack/rooms/T-Master-bath-shell.glb": "60334755ea67fd8a2dbbf283a297bd00dd9437cf2bde5ef520ccbb03649b97bb",
  "typical/indian-pack/rooms/T-Master-bath-indian.glb": "a072cb68ea046e78a57efdebd8d0c30c3687bf51096ceb99f34fdd23911548a3",
  "assets/T-Master-bath-day.png": "00aa9b89fda73800f1da4504d9db5a380755fa288bf7541f9f989834a610ca2e",
  "assets/previews/T-Master-bath-day.png": "17c2dc0800e06820ba93ec2787ed01b84ca37f0f7d7d17c25d9d4b915b0751de",
  "assets/T-Master-bath-lower.png": "a27a65c4d25c414bcea9e1ec60a3e786c34f4112368a54c7af0040c4b43763d9",
  "assets/previews/T-Master-bath-lower.png": "6daebacb8c1d375c64a595f313602d7f944d3f9a6143f03ac94c0a32d2ac45d9",
  "typical/indian-pack/rooms/T-Bed-2-shell.glb": "4f56030aab2c8ab5ff54872652fb4e06ea9e23452d9038eafb9b7ae18aa7ce4e",
  "typical/indian-pack/rooms/T-Bed-2-indian.glb": "e4002099c9220944f5aca9dfaa690795caf93215fc49fab202311e77de044714",
  "assets/T-Bed-2-day.png": "ed3b35acf10c8007ff3232c29cf08d905f139c2941a9a3f47ed9b67d024ac2f1",
  "assets/previews/T-Bed-2-day.png": "b044b49b812dec772ca4a1fb0eb83c53d1c77e5c40a0bbf329050b752b80a9f7",
  "assets/T-Bed-2-lower.png": "a65edf672d880eca837dc88c7f6b107beaf3953ff07cd894e18075e64a69a57a",
  "assets/previews/T-Bed-2-lower.png": "b31618e7063c4ed212fe2b84b9d6251ad897ffe91582d0f8de71fed71dfbe710",
  "typical/indian-pack/rooms/T-Bath-2-shell.glb": "48a8b3edc716295e4bc949ff439b33d8fcee4e0be113d0fb8087bdf154fae450",
  "typical/indian-pack/rooms/T-Bath-2-indian.glb": "4cd3d209e25df63e51d22f95da15d069e6e603c51f930bac264f464016638b50",
  "assets/T-Bath-2-day.png": "b5cf671176ea35c591623a9b7d15e3fe13c01534627885e5baeda029d4a340d2",
  "assets/previews/T-Bath-2-day.png": "91c597a3eadcafecb01e27d5ee7a8f24f84783e24bd6a11949ef48feda72f803",
  "assets/T-Bath-2-lower.png": "f9e769675bd00a08b1c1d6a9e848d71d1745b8bce3807ea3b6652a8523e2a1e0",
  "assets/previews/T-Bath-2-lower.png": "b062dec6397b76e7978a1d42ce43a47e8e0d0cad2ffafd65b06f418459107e71",
  "typical/indian-pack/rooms/T-Bed-3-shell.glb": "0736f58053098a2c58e78e0bf05368f8bcb64d28b2f52fab362ad8bf827d0c48",
  "typical/indian-pack/rooms/T-Bed-3-indian.glb": "b15f229cd73c17ba88e462a664b7b635d374a3f1d50b2f070589ab46f1a2c291",
  "assets/T-Bed-3-day.png": "673fae4d114847bc642bdaf0e8f6d0ecd216df7e86d8b0c0f96ab3c9060e75e5",
  "assets/previews/T-Bed-3-day.png": "be9df6fd90958dbd168bd17f03399bb3814f8aa80b6c6d8d0aad0742b2bbedbf",
  "assets/T-Bed-3-lower.png": "dd10cbee7935677b1968e0421a36da95952f3ab079a38522da68e0100c6363a5",
  "assets/previews/T-Bed-3-lower.png": "26c19158ba059332dedeb96f3b9eb31fbe5efdbaa3da5f10a753d769d99dcf54",
  "typical/indian-pack/rooms/T-Common-bath-shell.glb": "46e128315c9b67990c6b25c2e0e731e1aceaba811270aa75967f5edae62f3bf7",
  "typical/indian-pack/rooms/T-Common-bath-indian.glb": "60091c9af6d98b1fef82f0db6d5a46d217d069046dc397838985c7c2c2a18bfc",
  "assets/T-Common-bath-day.png": "f02b057747e8d3ba2cb0c3d5c94b98eabaec0321338df65021afd1107cc5d18b",
  "assets/previews/T-Common-bath-day.png": "4b7f254ee51d48bbe5dba1717743738686dc3aac3a9f85c7e3e13ad73d667b4d",
  "assets/T-Common-bath-lower.png": "83ab7cc4a3b95c8792c89c8a5b5aa3f31f0a4ca245ce83cd1ba3ec320cf0f41a",
  "assets/previews/T-Common-bath-lower.png": "5c49dbb6a0b0761f892d5ece3cabd3d2277c31f809ed43ef68d39bc87416c1d4",
  "typical/indian-pack/rooms/T-Hall-shell.glb": "8cd7ac651f1dcc690e2b767133e2ac44f394e835809b21772f15ae3ca87bc87a",
  "typical/indian-pack/rooms/T-Hall-indian.glb": "530e978fb50be2067273ef73b4073b78daf14f0d0e481d60a61d04c8374e0296",
  "assets/T-Hall-day.png": "972700525a7c9038b112e47beca31d2248e0761ea3163c94a028c377541a2151",
  "assets/previews/T-Hall-day.png": "5065487fd0d427033bdccd9eb8e76c1ee3cbb055b1b472cbf106212d975e49d8",
  "assets/T-Hall-lower.png": "1c5f0278bcda7d1688954e77e4aac6d6a224e764d5e9ae959f6a7ec52d7ff134",
  "assets/previews/T-Hall-lower.png": "832287d229a0c521810117c8f77c57f2098624a6647d7a61ff348bf14b713b48",
  "typical/indian-pack/rooms/T-Living-shell.glb": "97a285ebe9ce32e8970110852be545ad0bbbe3292b83656682f4c7b1a19ea76c",
  "typical/indian-pack/rooms/T-Living-indian.glb": "d2b43b0b40a55b48e365588c8b531d57057357ba1fdcb5251c6f6bccb1799029",
  "assets/T-Living-day.png": "f8f04103e23ee843b004c386470cc49fa93a445dc3ed0089dcfff950983a9c51",
  "assets/previews/T-Living-day.png": "a0d2ef103859816e47db00ea0de7393fc96bcbb090e53f9f343c2483509247b0",
  "assets/T-Living-lower.png": "b5f3afd16991c94ad6e12f62dcee17df8077454b91d2d119be932e360719531e",
  "assets/previews/T-Living-lower.png": "052744c0f83fc5918066e7f414982a4233c7b4142160da38e3d091b31957785d",
  "typical/indian-pack/rooms/T-Dining-shell.glb": "374a415961c2d5ba6ab8eeb4367dd2e4d27822d19da953537a27c10ab23598a9",
  "typical/indian-pack/rooms/T-Dining-indian.glb": "f11a814628a7829a844e89725122048f93c15daf3ae0e0e17ddbd4f1ae7589d0",
  "assets/T-Dining-day.png": "c4dcab20080b71a3b66362e8546f1ff13cd5ed8514b23da3e45c15a9de21dd1d",
  "assets/previews/T-Dining-day.png": "7b0e0197574b161e0c86c592e712cdd9c56d992f9f2ae8e480f72930603d0ac2",
  "assets/T-Dining-lower.png": "e3bae492f4b7b89c4638ccae5e30b919524d6de079fea4ef61f81717987b26ac",
  "assets/previews/T-Dining-lower.png": "f081db6de895d00810fa462cbc766e671bb1ca09f32eb02751bf62bc51d03717",
  "typical/indian-pack/rooms/T-Kitchen-shell.glb": "764140f2da51acbaa6a89f659ba64988ea0cd7ab5e44b29c7b5979811654fd42",
  "typical/indian-pack/rooms/T-Kitchen-indian.glb": "8ec310497a5f81ca43035813506c44ecd7d64f434ced4e26efbba0f429c86522",
  "assets/T-Kitchen-day.png": "20b74a29440dbf02c0bd965b7dac73074ae23461bd459a6fd07e298132c3470d",
  "assets/previews/T-Kitchen-day.png": "eb1536c6029e9706efaceacaa326ef6cd7f006d743f027c94d1d96700e54e61d",
  "assets/T-Kitchen-lower.png": "34d1ab3e9a07041df8aa5ef9d0ebcfec1d0bd40b9f8cbfc82d399d26f591ebc1",
  "assets/previews/T-Kitchen-lower.png": "c8014898fca5e759265615510e9436ba8cff79b879274175130da80c53e0e177",
  "typical/indian-pack/rooms/T-Bedroom-lobby-shell.glb": "034aff18782b8a575d0749ac06afaced9a2368105dffdc0c5afdbbb6dfcb24a7",
  "typical/indian-pack/rooms/T-Bedroom-lobby-indian.glb": "cc8c3f316b9e3763ccb62ab9a7a068014fa3dd4903b5eee86a14b29b102fcfab",
  "assets/T-Bedroom-lobby-day.png": "5ba0a43fa8e93c9ce788b34a8785c5e15da87b045ce6113e96dfb160dc5f58e2",
  "assets/previews/T-Bedroom-lobby-day.png": "f3386962fd787b47ba94324fbec8882b2a05b23c944f7d7bdf27b445eb08d8fc",
  "assets/T-Bedroom-lobby-lower.png": "aac34b54b0e6127b1828992758715f65c00c978593723427528a71977901b6e2",
  "assets/previews/T-Bedroom-lobby-lower.png": "cca8497f67f8f1db02840e6d8c17e4f747be3712c81ef2de3920c69df37c663c",
  "typical/indian-pack/rooms/T-Bed-4-shell.glb": "5d3facae5a2a2876c4d736274b655aba6db762b3244dc497a0ed320cd6511794",
  "typical/indian-pack/rooms/T-Bed-4-indian.glb": "a0f7b3593119f4efc0b885e17bf35fed1d53e496b8fe6c4eef8783384d57efad",
  "assets/T-Bed-4-day.png": "bd8bbd1403f7bccc7bd88944d23e6037075845c938ef38461ce42edfeb68da45",
  "assets/previews/T-Bed-4-day.png": "775f12ec4b7d49ed89f5ac60758f72102eb625acc42e99aa7d48dd0d6480dc49",
  "assets/T-Bed-4-lower.png": "464a4b296ebda53900b86e490a750e4198ef247234c166779bab2c5153788890",
  "assets/previews/T-Bed-4-lower.png": "dceda26ac21a92d8dd0be003d4e7ad753376a269710b7c633e29188ad2fe1a48",
  "typical/indian-pack/rooms/T-shell-shell.glb": "d7ccba09a5ecb98f1f853234900eb615bf464013c8c007ffb5799d4dfeb79040",
  "typical/indian-pack/rooms/T-shell-indian.glb": "3316bb010d33522c2675ee6d238bdcceada1cdf4294807d392b7f8dc5f68443f",
  "assets/T-shell-day.png": "8cdc8d38ea95de059e37a4e0f6394fa3e97564b74ae9e45fbc64dffbf88aa124",
  "assets/previews/T-shell-day.png": "c3b3eb4a6ffb53bf9fd8548012227b2b09a6b53d5b59f3e7e74902cb838aabaf",
  "assets/T-shell-lower.png": "1d27c168d520b9e8024c1a74ec0c4882e8eceab33bb6cb8ba8cd9a3897812c69",
  "assets/previews/T-shell-lower.png": "811a9b8eecd9e52ced1f68c013f27dd302f93bf35fc1d05073c9e16db91c2194",
  "typical/indian-pack/rooms/T-indian-moving.glb": "27714d57cf6bdb086ab830e42ed50936b8f538ffec835999be7acd9d3ac92ef9",
  "typical/indian-pack/rooms/T-pictures-1.glb": "b0765168acb238427c2b0c13e7c37156ec583a9199f1be3a7d94a4424f592950",
  "typical/indian-pack/rooms/T-pictures-2.glb": "198c506c754f2cced4c496217ec8c5e3180c65d650b12df694238dff86aec595",
  "typical/indian-pack/rooms/T-pictures-3.glb": "0187ba2d6eeb5e8d27c4251f6515250edec3b25a48db606e657ee297476147d0",
  "typical/indian-pack/textures/art_couplets_gold.jpg": "e3f2583892fb5c691554dd26c2d513e7d4ebcbab2132400ee649670157269382",
  "typical/indian-pack/textures/art_floral_spread.jpg": "7c467e591d8d6893d2af136b2a96d1a9d0317392006b0813b41bb1fc6f52a658",
  "typical/indian-pack/textures/art_verses_pair.jpg": "225d0cc3f2394b35d1592a70636d55fa11be8493a16e47661137c44e6026c1e1",
  "typical/indian-pack/textures/rug_star_f2_col.jpg": "e7418710e57e308e76289889725f63cf04893bd413438bb8d2639e3cbdf5cc49",
  "typical/indian-pack/textures/rug_star_f3_col.jpg": "ba850a8910a2a0ba2dea5418257a1b24d1f254b5ecf56097fcde7504d8dbb17d",
  "assets/typical-parts.json": "027603f2d56e58ecb375e2b16479ea01d45c316c744e117cecb9ac880a1291cb",
  "assets/typical-packs.json": "c7d78df65983ec3dc5b38db2bbcb9388a6c90ae557359b842387cb4b04e6a567",
  "assets/typical-accents.json": "910aa1b890686900260ac3fc3391915c4c7266553ba4125301513eb97a160324",
  "assets/typical-level.json": "04a825ae07f29a961a6ec0fd2f3a8ca7787adac0f9a9ccbef5919d5f846b03c6",
  "assets/typical-people-probes.json": "adc4c73a927b4264b796aeaab88b6bf98c3efc0f45d093ea0cbeaf5df6305d7e",
  "assets/watchman.glb": "6c49decbb6582a578519637f298c203d8c98c97b54acd6bcebeeefda25b0285b",
  "assets/family/detail/daughter-head-90f95719.webp": "90f95719e58caee5222a70959a85c4be956efd6c65837b402e5c3fe6ec0f315d",
  "assets/family/detail/daughter-head-n-9dd4dcf4.webp": "9dd4dcf4ede50f7fe0390ab07dc70f0c93db95936399cfa8bb5038c3f21feb01",
  "assets/family/detail/mother-head-1943c756.webp": "1943c7561ed2d49b8318306efe4d4a25365646fdbaf4e80ee78ae15907359e03",
  "assets/family/detail/son-head-541d5356.webp": "541d5356261460354624024ffca1caea9273a62f674a4896e9a6cc2098744aab",
  "assets/neighbours/CREDITS.md": "f2d82c1d1b4ccd5aedfaa25fcc91dbbb1f0a2f7378f481ef2ba6af9a488787cf",
  "assets/neighbours/neighbours.glb": "6a5f8c36be031513efcd8978b176807c870c9bb377e5afdd6433e2ab77944668",
  "assets/neighbours/neighbours.json": "961053cbc0219c4d64af7de3ac96efd086cbec508ee8ad74ae1290451ca2c64b",
  "assets/neighbours/sun.jpg": "7523dbe36004b0256f12e37f7a347462fcd847f306c23268860e1d47580ab7f3",
  "assets/neighbours/surfaces_c.jpg": "770d781ed7ee747f90c6f22d207e318dce7c98ddd8663f99b48613c579023265",
  "assets/neighbours/surfaces_n.jpg": "406a84f2270fcfa81a297727135a8ab556e505f272acd9e1cbccfcf0e5c598d2",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-day-band.jpg": "afcb7392dcd724c0872a8b0e9983a505eaf9e0d3c4109452b1ae81c70c56310d",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-day-top.jpg": "d99d4b65b3382203106d6f4fef17949245bd167e6cdaf26b721757016d365594",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-evening-band.jpg": "30f92070783b85f9f3da3adc418f13a2f9c3c454df7989580aff1ad9d9bb2998",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-evening-top.jpg": "ada3106fe0f30216460a4c9948f7b9e03cde17b446c96692b1c60318140b75c2",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-leaves-shape.jpg": "4010b809bce1bc93f07535c701be9a65f899d16ae0c8a58531f298332db836c1",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-leaves.jpg": "cdda37b2db9e6cf93a0201aaf8d34ebe4408266c8183241a40083b10a3a80863",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-light-day.jpg": "294754c5a6862ee640e0ab692da4f7870d2a4ad22cf725e1284f8e939842c28f",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-light-night.jpg": "c92d0791a0498731c40dc8a72afd95447fd45b416ac3c9a913698c4001405092",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-night-band.jpg": "8ec79a699ff1ba8c40e1f2c6439e7a1e74dd9bec2cfa590b7656824309f41854",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-night-top.jpg": "f338e5a2c82957aeee1e45494dce09a036cd159f224e590aeb619aeb9f1efa92",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-surfaces.jpg": "cf1a3755541f1330d4bc99ccbca39ec73866b6f0157211a46bdcea3bdd676faf",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-windows-glass.jpg": "9fbf77b77258de9839fb4dd4f80abbdbf46c143223e88d31ff67375fd8adc112",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-windows-lit.jpg": "18942485bcfba3bbf798f753f05cf6b02017c670ab88da7641e2fe722e684966",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside-windows.jpg": "dc96b9446a091cff55f0f44e97d7466e070f681c0ddb574d2fa3e4f03088b55b",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside.glb": "7c3000822a803ee53e074b290abb0703d2ed81d90c38cfa203c7cf5139fe2f79",
  "assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/outside.json": "a5559649a587af5269520c53b1ebd93f3a980f440f2dc2a106d53a9818c8024c",
  "indian-pack/rooms/F4-Hall-shell.glb": "3fdae5f26bfc566d702bf7a12c64b4901a85981259e84e66c719afc62d382e62",
  "indian-pack/rooms/F4-Hall-indian.glb": "535eab5a1eb6aee24c93b3e4c93fde42d3c1f0a7a757315b8c3322d2423b753e",
  "indian-pack/rooms/F4-indian-moving.glb": "9be978e5f0b28f6de1f9bd7c8eeae56da2fe67ccd71482b9aca821b33d1073c2",
  "indian-pack/rooms/F5-indian-moving.glb": "b1999001eb1bfcb98a3f3fc4739b7f9352d1601d1724a99c48c1da2be2066843",
  "indian-pack/rooms/F5-Arrival-landing-indian.glb": "f9405e993032b19c63e8e5d022458504026f2b4c7be9dbdc64fbe22777850044",
  "indian-pack/rooms/F4-Living-indian.glb": "d8b4156f4fe80bfd8db872bad406945c0c653dafa17c76848d3be42fde632f96",
  "indian-pack/rooms/F4-shell-indian.glb": "4dd9d257cfd75a79e9d8cb48f81f692d03b6763ee38658f4ff84ae05d0e18ece",
  "assets/previews/F4-Bed-2-lower.png": "f0d0e88e1f8695232448ed44a737968bc89754af9ffd3b061b456f28291a30a8",
  "assets/previews/F4-Master-bed-lower.png": "78be4de3a2aa1d0832f730a62e52d7fb055c635c15716db8afd9d36760348775"
});
const SHARED_LIGHTMAPS=Object.freeze({
  "assets/F4-Bath-2-day.png": {
    "path": "../versions/final/assets/F4-Bath-2-day.png",
    "sha256": "0cbb1d5651569cdaab8a728c0a394a2fc67912b1836eab642eb6b93a9ce517a6",
    "bytes": 133491
  },
  "assets/F4-Bath-2-fire.png": {
    "path": "../versions/final/assets/F4-Bath-2-fire.png",
    "sha256": "3333d7eb3f8369d5d4da8c646a6ddd273ab1ccda44df95cb40540cbda653ac33",
    "bytes": 2457
  },
  "assets/F4-Bath-2-lower.png": {
    "path": "../versions/final/assets/F4-Bath-2-lower.png",
    "sha256": "888bd3e9e111cac828f3f65e485044f3d4fe6cb02be7a35b4160dd7aa11c8b86",
    "bytes": 257763
  },
  "assets/F4-Bath-2-upper.png": {
    "path": "../versions/final/assets/F4-Bath-2-upper.png",
    "sha256": "3333d7eb3f8369d5d4da8c646a6ddd273ab1ccda44df95cb40540cbda653ac33",
    "bytes": 2457
  },
  "assets/F4-Bed-2-day.png": {
    "path": "../versions/final/assets/F4-Bed-2-day.png",
    "sha256": "b9970a296583179ced8b68e806994d87e04e69a9f2ad9083f873bdc930e96aee",
    "bytes": 436590
  },
  "assets/F4-Bed-2-fire.png": {
    "path": "../versions/final/assets/F4-Bed-2-fire.png",
    "sha256": "d7507704d70357292a6c19b36fe114eaa022007e2fe5de4f952a5a53159ecb27",
    "bytes": 6883
  },
  "assets/F4-Bed-2-lower.png": {
    "path": "../versions/final/assets/F4-Bed-2-lower.png",
    "sha256": "5676eac2d6e39a7d7691d103fa49270bbbaf5f713652ca7df3553ced1c8a185b",
    "bytes": 578624
  },
  "assets/F4-Bed-2-upper.png": {
    "path": "../versions/final/assets/F4-Bed-2-upper.png",
    "sha256": "a10cb7c1613bd5444e646a08e00ad5026662c7ff396536e9a70dc2629496b424",
    "bytes": 7291
  },
  "assets/F4-Bed-3-day.png": {
    "path": "../versions/final/assets/F4-Bed-3-day.png",
    "sha256": "b361691e7ccd726edd7548a743655c75aa66347a3c5013cf8dc88b8beeb64494",
    "bytes": 442623
  },
  "assets/F4-Bed-3-fire.png": {
    "path": "../versions/final/assets/F4-Bed-3-fire.png",
    "sha256": "94d70ac08b5493573df9eabc0d07cd2b3316cc32db0ef897d637517e305850af",
    "bytes": 6918
  },
  "assets/F4-Bed-3-lower.png": {
    "path": "../versions/final/assets/F4-Bed-3-lower.png",
    "sha256": "a833eb5c7f495273c51e4f34d21fd70f9152b892a3d1b757eb8863ee51ebcae8",
    "bytes": 627711
  },
  "assets/F4-Bed-3-upper.png": {
    "path": "../versions/final/assets/F4-Bed-3-upper.png",
    "sha256": "64651797aa05eff211331085d72f57ff5aa400367760d5bc4eb6ee61b3d8e104",
    "bytes": 6614
  },
  "assets/F4-Common-WC-day.png": {
    "path": "../versions/final/assets/F4-Common-WC-day.png",
    "sha256": "7d285c92a16aac07c690f900054f768f903323ddff5260ca5827eed9c45b6e5e",
    "bytes": 127948
  },
  "assets/F4-Common-WC-fire.png": {
    "path": "../versions/final/assets/F4-Common-WC-fire.png",
    "sha256": "0e4ea277f1b41acf1409f68bac495228fbc597a2f58cbc9a467d64b11bf964be",
    "bytes": 2450
  },
  "assets/F4-Common-WC-lower.png": {
    "path": "../versions/final/assets/F4-Common-WC-lower.png",
    "sha256": "51d9bb4413ff51b700b28874cd97c7a757cd4176a5ef80bb16f3afd7bd955d55",
    "bytes": 248731
  },
  "assets/F4-Common-WC-upper.png": {
    "path": "../versions/final/assets/F4-Common-WC-upper.png",
    "sha256": "cf0ee82c8cfe4382951369274b660ea0d933704b71d9de98512aba056286417a",
    "bytes": 2296
  },
  "assets/F4-Dining-day.png": {
    "path": "../versions/final/assets/F4-Dining-day.png",
    "sha256": "14b76e592239ce1b84a5a8b3feec399c52a18c5839ff00216ee16ba43c05323c",
    "bytes": 1240087
  },
  "assets/F4-Dining-fire.png": {
    "path": "../versions/final/assets/F4-Dining-fire.png",
    "sha256": "8c5f11149d57cf38ee7244c2d8f056e32c9f2485877b412e692b831d19d08cfc",
    "bytes": 20332
  },
  "assets/F4-Dining-lower.png": {
    "path": "../versions/final/assets/F4-Dining-lower.png",
    "sha256": "6c34b3ba8f9b3d4e963a1963f8b5f9f42acdb4ed083ffd8265327027848903ad",
    "bytes": 1418678
  },
  "assets/F4-Dining-upper.png": {
    "path": "../versions/final/assets/F4-Dining-upper.png",
    "sha256": "ead5d0f5d3a33a9bb9d5ca924abdbc480608203b6767bd6255708baa104c8982",
    "bytes": 114747
  },
  "assets/F4-Hall-day.png": {
    "path": "../versions/final/assets/F4-Hall-day.png",
    "sha256": "686bbc917b22e62e620968075d0b630c08b9d7c54c7d1874e8d94ce0beead1c9",
    "bytes": 220904
  },
  "assets/F4-Hall-fire.png": {
    "path": "../versions/final/assets/F4-Hall-fire.png",
    "sha256": "408ecf5a84dbd55b327d314e6c04305fde3c339b89b440e4a8fd147f4dad71d1",
    "bytes": 5690
  },
  "assets/F4-Hall-lower.png": {
    "path": "../versions/final/assets/F4-Hall-lower.png",
    "sha256": "f29dc9599177922d97010cb8590cbd298d656da1fe446a4f0aef90e588cbfd69",
    "bytes": 532421
  },
  "assets/F4-Hall-upper.png": {
    "path": "../versions/final/assets/F4-Hall-upper.png",
    "sha256": "bccd98a885646f8499190012860bf8abfed42fb7833d96c0caf27e7db3626666",
    "bytes": 25839
  },
  "assets/F4-Kitchen-day.png": {
    "path": "../versions/final/assets/F4-Kitchen-day.png",
    "sha256": "189832bfd823e52c7d087fd4dbc816caf08aa4834f9fff68ffb715bc4a5ff45a",
    "bytes": 521934
  },
  "assets/F4-Kitchen-fire.png": {
    "path": "../versions/final/assets/F4-Kitchen-fire.png",
    "sha256": "408ecf5a84dbd55b327d314e6c04305fde3c339b89b440e4a8fd147f4dad71d1",
    "bytes": 5690
  },
  "assets/F4-Kitchen-lower.png": {
    "path": "../versions/final/assets/F4-Kitchen-lower.png",
    "sha256": "1188980c6f6267650708668d22817b88aefc6fb37b454de302aeeb8cad1d65cf",
    "bytes": 585596
  },
  "assets/F4-Kitchen-upper.png": {
    "path": "../versions/final/assets/F4-Kitchen-upper.png",
    "sha256": "ed715ebedea3d0b5d12af677294224ebba56fb3f0bee7318ad422f8fefd913e7",
    "bytes": 27203
  },
  "assets/F4-Landing-day.png": {
    "path": "../versions/final/assets/F4-Landing-day.png",
    "sha256": "ff278073d5472c433fa15732de0a192d2a641fbf3fbafad4b795ffe216f2a708",
    "bytes": 510496
  },
  "assets/F4-Landing-fire.png": {
    "path": "../versions/final/assets/F4-Landing-fire.png",
    "sha256": "9c0bcbedd74aeb2de3c67c646b823597268380db20e7af03616e453cc7ebfc5b",
    "bytes": 5696
  },
  "assets/F4-Landing-lower.png": {
    "path": "../versions/final/assets/F4-Landing-lower.png",
    "sha256": "29bac685b65307ef9b83a9d656d58845dc376b7286b0f6a76e73660d656c0863",
    "bytes": 1005810
  },
  "assets/F4-Landing-upper.png": {
    "path": "../versions/final/assets/F4-Landing-upper.png",
    "sha256": "3d422497fb6c96a5b07bd6da6bc2cd174b12bc97fdf5491b48c241bed31a66cc",
    "bytes": 620441
  },
  "assets/F4-Living-day.png": {
    "path": "../versions/final/assets/F4-Living-day.png",
    "sha256": "6befba539b594c1e70788a0d0b22ce03df1ca3d14c568c43cb07a30495aa926e",
    "bytes": 1635391
  },
  "assets/F4-Living-fire.png": {
    "path": "../versions/final/assets/F4-Living-fire.png",
    "sha256": "8c5f11149d57cf38ee7244c2d8f056e32c9f2485877b412e692b831d19d08cfc",
    "bytes": 20332
  },
  "assets/F4-Living-lower.png": {
    "path": "../versions/final/assets/F4-Living-lower.png",
    "sha256": "d7d87ba6aab91586cb9f7a65a877336bfe1cad5d8639228c17b5b75424c1edb8",
    "bytes": 2717222
  },
  "assets/F4-Living-upper.png": {
    "path": "../versions/final/assets/F4-Living-upper.png",
    "sha256": "44548a8a5f17081c12cb69c9400c69fe0e93ad937bb6ca1a38551eecfc93006e",
    "bytes": 597247
  },
  "assets/F4-Master-bath-day.png": {
    "path": "../versions/final/assets/F4-Master-bath-day.png",
    "sha256": "b187875ba6c728754f4dd184e93dd6639c29571ccbd3fa6d3782eec5cea45e14",
    "bytes": 97610
  },
  "assets/F4-Master-bath-fire.png": {
    "path": "../versions/final/assets/F4-Master-bath-fire.png",
    "sha256": "965e2821db6f7d87ee7efe2b73d183d2e150362566b0a95c18b95d870e9d7247",
    "bytes": 2497
  },
  "assets/F4-Master-bath-lower.png": {
    "path": "../versions/final/assets/F4-Master-bath-lower.png",
    "sha256": "fa9efad70c1f4099e8973ea7952e8ec0e2af09c47351c40879606825ae476298",
    "bytes": 245256
  },
  "assets/F4-Master-bath-upper.png": {
    "path": "../versions/final/assets/F4-Master-bath-upper.png",
    "sha256": "965e2821db6f7d87ee7efe2b73d183d2e150362566b0a95c18b95d870e9d7247",
    "bytes": 2497
  },
  "assets/F4-Master-bed-day.png": {
    "path": "../versions/final/assets/F4-Master-bed-day.png",
    "sha256": "5b5639b6cfaf03f7e51d9305bd5192ca7c89c3a900690e2ee4f9679efb66628b",
    "bytes": 487951
  },
  "assets/F4-Master-bed-fire.png": {
    "path": "../versions/final/assets/F4-Master-bed-fire.png",
    "sha256": "3f7892efcab4803a0f3ffde0c0b2c63eefade95bdb8de03f61ddcc7255f0db4c",
    "bytes": 7182
  },
  "assets/F4-Master-bed-lower.png": {
    "path": "../versions/final/assets/F4-Master-bed-lower.png",
    "sha256": "89577853985dd0437b3a1cd11d6a785aa44e0ca645075c621722ed7a31f613df",
    "bytes": 634170
  },
  "assets/F4-Master-bed-upper.png": {
    "path": "../versions/final/assets/F4-Master-bed-upper.png",
    "sha256": "d6930726f1cf2aff36c0fd13f0546e612d3839d34755db90ab18d8f177dfaa81",
    "bytes": 6746
  },
  "assets/F4-Open-lounge-day.png": {
    "path": "../versions/final/assets/F4-Open-lounge-day.png",
    "sha256": "03e96208c35131e1cdea6ef2829533f8f97e7cff8e16519288a5ad18c847e89b",
    "bytes": 252733
  },
  "assets/F4-Open-lounge-fire.png": {
    "path": "../versions/final/assets/F4-Open-lounge-fire.png",
    "sha256": "408ecf5a84dbd55b327d314e6c04305fde3c339b89b440e4a8fd147f4dad71d1",
    "bytes": 5690
  },
  "assets/F4-Open-lounge-lower.png": {
    "path": "../versions/final/assets/F4-Open-lounge-lower.png",
    "sha256": "d461ba5f23a567abb4aa9a4a71d09867ab857cdc6a8eb42cef396577d266557a",
    "bytes": 513893
  },
  "assets/F4-Open-lounge-upper.png": {
    "path": "../versions/final/assets/F4-Open-lounge-upper.png",
    "sha256": "8e296e09ccc235bf8610a16e962c56bf801a6168949703cdd28d7a5cf35eabf9",
    "bytes": 181479
  },
  "assets/F4-shell-day.png": {
    "path": "../versions/final/assets/F4-shell-day.png",
    "sha256": "2e4b0262af7d42a58dccb1523f4791c152581b4ac9d14ddee480b4bda0fbc93a",
    "bytes": 872389
  },
  "assets/F4-shell-fire.png": {
    "path": "../versions/final/assets/F4-shell-fire.png",
    "sha256": "1ef18590ca94b76a2c62b21044258f668867799bb019a52279506b7377a99112",
    "bytes": 5697
  },
  "assets/F4-shell-lower.png": {
    "path": "../versions/final/assets/F4-shell-lower.png",
    "sha256": "1ca84d528ce33defb541602b230fe0fd3b28aa52560f14a57c3c247fec9c9aeb",
    "bytes": 859879
  },
  "assets/F4-shell-upper.png": {
    "path": "../versions/final/assets/F4-shell-upper.png",
    "sha256": "de6123e019bcff57f0b7e2404b61d90186e99675e77c88cb7eeb3ca2d9119006",
    "bytes": 226335
  },
  "assets/F5-Arrival-landing-day.png": {
    "path": "../versions/final/assets/F5-Arrival-landing-day.png",
    "sha256": "74ff615f7deb94607bf5431b5d8c1196687146e5fcbca5f0878e343032739247",
    "bytes": 376151
  },
  "assets/F5-Arrival-landing-fire.png": {
    "path": "../versions/final/assets/F5-Arrival-landing-fire.png",
    "sha256": "f6ae0c10851ca38180de28232792a2f46b6acc894dd9ec5bbefca1e12f02aeb3",
    "bytes": 29636
  },
  "assets/F5-Arrival-landing-lower.png": {
    "path": "../versions/final/assets/F5-Arrival-landing-lower.png",
    "sha256": "650c9eded4563d0ca8c7326c4e1419ccf44198d8b96e8e3187a39084a9fcd3f6",
    "bytes": 159487
  },
  "assets/F5-Arrival-landing-upper.png": {
    "path": "../versions/final/assets/F5-Arrival-landing-upper.png",
    "sha256": "b16d5a06c80f5570b50419d2f7e7246addd4d6f4cee1fcd936b11bb25c50df1c",
    "bytes": 578166
  },
  "assets/F5-Bathroom-day.png": {
    "path": "../versions/final/assets/F5-Bathroom-day.png",
    "sha256": "eb5eee6f2df0637cb3f7ab96925979f0e53b67ea0fa6898e879121e0a68d6021",
    "bytes": 124247
  },
  "assets/F5-Bathroom-fire.png": {
    "path": "../versions/final/assets/F5-Bathroom-fire.png",
    "sha256": "a65182bf94d7a4a4365876a8881249b59d6e6cf44673259e8220fbb72260199a",
    "bytes": 2273
  },
  "assets/F5-Bathroom-lower.png": {
    "path": "../versions/final/assets/F5-Bathroom-lower.png",
    "sha256": "fec7faaca06a18fb3e2ebcb85c9e2e3a81d0ea8220bbe9ed7e616f92c4b4d8fa",
    "bytes": 2446
  },
  "assets/F5-Bathroom-upper.png": {
    "path": "../versions/final/assets/F5-Bathroom-upper.png",
    "sha256": "efe0fca9a324e3f74bf364315b0e4d05abb8cd1f8abbf7e2126204ecddb5eff3",
    "bytes": 250987
  },
  "assets/F5-Home-theater-day.png": {
    "path": "../versions/final/assets/F5-Home-theater-day.png",
    "sha256": "9d00e10b9a7b20270af5c66be0cc6ab98dfeaddec6ea8f9aca129b3944f08658",
    "bytes": 766673
  },
  "assets/F5-Home-theater-fire.png": {
    "path": "../versions/final/assets/F5-Home-theater-fire.png",
    "sha256": "0da4d5e95fb0ba767708c2fc0fd98919445aef525b42989b2617eedf9786a593",
    "bytes": 24630
  },
  "assets/F5-Home-theater-lower.png": {
    "path": "../versions/final/assets/F5-Home-theater-lower.png",
    "sha256": "8d15b68fe5526b878d0954e9c5750aee7d371fc4cf83a6e7ec8eee34111d9b8b",
    "bytes": 23930
  },
  "assets/F5-Home-theater-upper.png": {
    "path": "../versions/final/assets/F5-Home-theater-upper.png",
    "sha256": "5b7dc5cceda5bc3ed35303169b8b393348ddb8432e582529b30c7cb7d17cb4d9",
    "bytes": 2384707
  },
  "assets/F5-shell-day.png": {
    "path": "../versions/final/assets/F5-shell-day.png",
    "sha256": "8e894f8b5bb98bb1efb75518506d5627fff0440bd951bb2e709feb6bb026db32",
    "bytes": 380267
  },
  "assets/F5-shell-fire.png": {
    "path": "../versions/final/assets/F5-shell-fire.png",
    "sha256": "b4291bb0715d513352779710e08c194b287f19b5deed36f67ed30133bd1da0b4",
    "bytes": 9848
  },
  "assets/F5-shell-lower.png": {
    "path": "../versions/final/assets/F5-shell-lower.png",
    "sha256": "cbc9187bbf0ef914b8b8cf8a4f243b6762976e735562d576ce65ca8203e79738",
    "bytes": 295907
  },
  "assets/F5-shell-upper.png": {
    "path": "../versions/final/assets/F5-shell-upper.png",
    "sha256": "a125513da576e0c2b233e536effb398843ad466f28ade4871aee8eaa4738d937",
    "bytes": 535728
  },
  "assets/F5-Upper-bedroom-day.png": {
    "path": "../versions/final/assets/F5-Upper-bedroom-day.png",
    "sha256": "39070e5e3371477f2d76bff8710536ac59d1c7cc9b840025e3a504e831c502f6",
    "bytes": 463547
  },
  "assets/F5-Upper-bedroom-fire.png": {
    "path": "../versions/final/assets/F5-Upper-bedroom-fire.png",
    "sha256": "c34505acaa496325889f45d557799872989fc848ea0a4efccb7e0f157b110628",
    "bytes": 6488
  },
  "assets/F5-Upper-bedroom-lower.png": {
    "path": "../versions/final/assets/F5-Upper-bedroom-lower.png",
    "sha256": "b393d4b1cddc3a6c3ecbbb7e22025627575174633d117810af64f09e9d727e4d",
    "bytes": 7134
  },
  "assets/F5-Upper-bedroom-upper.png": {
    "path": "../versions/final/assets/F5-Upper-bedroom-upper.png",
    "sha256": "91855052870da1c143a5a76d60b703ee95fe0f9598c6518d18143b398d82bfb4",
    "bytes": 641548
  },
  "assets/terrace-day.png": {
    "path": "../versions/final/assets/terrace-day.png",
    "sha256": "89d2a73256343f79757eedaa6dcdc3306da8ef9f52d5864b3a74d1a58c93f4f1",
    "bytes": 5114507
  },
  "assets/terrace-fire.png": {
    "path": "../versions/final/assets/terrace-fire.png",
    "sha256": "caef840d5b030368dd5f2c7311181e043924b17bf1de5022ade24c88f3d3e2b8",
    "bytes": 2655097
  },
  "assets/terrace-lower.png": {
    "path": "../versions/final/assets/terrace-lower.png",
    "sha256": "d6b55e335cc9870f0a3c2f051fbcfe4a38ce0673628462c179bdde929c34609e",
    "bytes": 45909
  },
  "assets/terrace-upper.png": {
    "path": "../versions/final/assets/terrace-upper.png",
    "sha256": "b629e864bdb78c68fffdf228e7d1865aea06cd922eefff7812508efb2e763647",
    "bytes": 4269759
  }
});
function releaseAssetURL(path){
  const root=new URL(".",document.baseURI),url=new URL(path,document.baseURI);
  if(url.origin===root.origin&&url.pathname.startsWith(root.pathname)){
    const key=decodeURIComponent(url.pathname.slice(root.pathname.length));
    if(Object.hasOwn(SHARED_LIGHTMAPS,key)){
      const shared=SHARED_LIGHTMAPS[key],target=new URL(shared.path,document.baseURI);
      target.searchParams.set("v",shared.sha256);return target.href;
    }
    if(Object.hasOwn(RELEASE_ASSET_HASHES,key)){
      url.searchParams.set("v",RELEASE_ASSET_HASHES[key]);return url.href;
    }
  }
  return path;
}
// END release asset revisions


const $=id=>document.getElementById(id);
performance.setResourceTimingBufferSize(4096);
const indianMaterials=createIndianMaterials(THREE);
const startedAt=performance.now();
const renderer=new THREE.WebGLRenderer({canvas:$("scene"),antialias:true,preserveDrawingBuffer:true});
const cleanCube=createCubeCleaner({THREE,renderer});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.2;
const scene=new THREE.Scene();
scene.background=new THREE.Color("#a0bac7");
const camera=new THREE.PerspectiveCamera(65,innerWidth/innerHeight,.04,120);
const loader=new GLTFLoader();
const draco=new DRACOLoader();draco.setDecoderPath("./vendor/draco/");draco.setWorkerLimit(2);
loader.setDRACOLoader(draco);
const indianPack=new IndianPack({THREE,GLTFLoader,dracoLoader:draco,base:"./indian-pack/"});
const loadIndianAsset=indianPack.loader.loadAsync.bind(indianPack.loader);
indianPack.loader.loadAsync=(url,...options)=>loadIndianAsset(releaseAssetURL(url),...options);

function canonicalTextureURL(uri,base="./indian-pack/rooms/"){
  return new URL(releaseAssetURL(new URL(uri,new URL(base,document.baseURI)).href),document.baseURI).href;
}
const sharedTextures=createSharedTextures({
  async decode(url,texture){
    const response=await fetch(url,{cache:"force-cache"});
    if(!response.ok)throw Error("Shared texture reload failed: HTTP "+response.status+" "+url);
    return createImageBitmap(await response.blob(),{imageOrientation:texture.flipY?"flipY":"none",
      premultiplyAlpha:"none",colorSpaceConversion:"none"});
  },
  evict(image){
    for(const [key,value] of Object.entries(THREE.Cache.files))if(value===image)THREE.Cache.remove(key);
  },
});
indianPack.textures=sharedTextures.scope(uri=>canonicalTextureURL(uri),{persistent:true});
renderer.domElement.addEventListener("webglcontextlost",event=>{
  event.preventDefault();notify("Graphics were interrupted. Waiting to restore your visit...",30000);
});
renderer.domElement.addEventListener("webglcontextrestored",()=>{
  notify("Graphics restored. Reloading your visit...",30000);location.reload();
});
const transientAtlasQueue=createAtlasQueue();
const atlasGroups=["day","lower","upper","fire"];
let zeroAtlas;
function blackAtlas(){
  if(!zeroAtlas){
    zeroAtlas=new THREE.DataTexture(new Uint8Array([0,0,0,255]),1,1);
    zeroAtlas.colorSpace=THREE.NoColorSpace;zeroAtlas.generateMipmaps=false;
    zeroAtlas.minFilter=THREE.NearestFilter;zeroAtlas.magFilter=THREE.NearestFilter;
    zeroAtlas.needsUpdate=true;
  }
  return zeroAtlas;
}
function atlasPriority(definition){
  const priorityFloor=neighbourCovered&&nativeCoverFloor||floorOf(state.position[2]);
  if(nativeOpenPins>0&&nativeOpenZones.has(definition.id)&&(!neighbourCovered||nativeCoverFloor==="F4"))return 3;
  if(definition.floor!==priorityFloor)return 0;
  const [x,y]=state.position,r=definition.rect;
  return !definition.id.endsWith("shell")&&x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3]?2:1;
}
function atlasSettings(definition,pack,front){
  const shade=roomShade(definition),dark=lampsOff(definition);
  const weights=presetLightWeights(state.preset,state.fire,definition,dark,shade);
  const result={dayCeiling:presetDayCeiling(state.preset,definition,shade,dark),lampCeiling:presetLampCeiling(state.preset,dark),
    weights:weights.map((weight,index)=>groupColor(definition,index).multiplyScalar(weight).toArray())};
  if(front){
    const frontShade=roomShade(front),off=lampsOff(front);
    const other=presetLightWeights(state.preset,state.fire,front,off,frontShade);
    result.frontCeiling=presetDayCeiling(state.preset,front,frontShade,off);result.frontLampCeiling=presetLampCeiling(state.preset,off);
    result.frontWeights=other.map((weight,index)=>groupColor(front,index).multiplyScalar(weight).toArray());
  }
  result.sourceEpoch=pack.sourceEpoch||0;
  return result;
}
function updateFixtureGlows(pack){
  roomModels.get(pack.name)?.model.traverse(object=>{
    if(object.isMesh)for(const material of materialList(object.material))
      if(material.userData.fixtureGlow)material.emissiveIntensity=pack.disabled?0:state.preset==="day"?.12:.65;
  });
}
async function performTransientPack(definition,preview=false,entry=false){
  if(entry)throw Error("Typical homes do not have a separate entry atlas");
  if(JSON.stringify(definition.zero_groups)!==JSON.stringify(["upper","fire"]))
    throw Error("Typical black-map audit is missing: "+definition.id);
  const own=roomModels.get(definition.id),size=preview?128:definition.render_resolution||definition.resolution;
  const small=preview||size===128,black=blackAtlas();
  await uploadTexture(black);
  const ranges=atlasGroups.map(group=>{
    const range=definition.ranges?.[group]??(definition.encoding==="RGBM32"?32:null);
    if(!Number.isFinite(range)||range<32)throw Error("Missing HDR range: "+definition.id+"/"+group);
    return range;
  });
  const target=ownTypicalResource(definition,new THREE.WebGLRenderTarget(size,size,
    {depthBuffer:false,type:THREE.HalfFloatType}));
  target.texture.channel=1;
  const blend=ownTypicalResource(definition,createAtlasBlend([black,black,black,black],ranges,definition,false));
  const pack={name:definition.id,target,blend,encoded:[],preview:small,
    disabled:controls.find(control=>control.kind==="light"&&control.room===definition.id)?.on===false};
  const previous=packs.find(item=>item.name===definition.id);
  if(previous)throw Error("Typical atlas was registered twice: "+definition.id);
  pack.streamed=ownTypicalResource(definition,createTransientAtlas({
    zeroGroups:definition.zero_groups,queue:transientAtlasQueue,priority:()=>atlasPriority(definition),
    async load(group){
      const url=releaseAssetURL("./assets/"+(small?"previews/":"")+definition.template_id+"-"+group+".png");
      const texture=await retryRoomAsset(()=>loadLightmap(url),url);
      if(texture.image.width!==size||texture.image.height!==size){
        texture.image.close();texture.dispose();throw Error("Typical lightmap dimensions changed: "+url);
      }
      return texture;
    },
    upload:uploadTexture,
    render(textures,settings){
      const u=blend.uniforms,previous=renderer.getRenderTarget();
      const face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
      try{
        for(const [index,group] of atlasGroups.entries()){
          u["t"+index].value=textures.get(group)||black;
          u["c"+index].value.fromArray(settings.weights[index]);
          if(u.doorRect)u["d"+index].value.fromArray(settings.frontWeights[index]);
        }
        u.dayCeiling.value=settings.dayCeiling;u.lampCeiling.value=settings.lampCeiling;
        if(u.doorRect){u.doorCeiling.value=settings.frontCeiling;u.doorLampCeiling.value=settings.frontLampCeiling;}
        (own.resources?.materials||indianMaterials).setWeights(pack.name,[0,1,2,3].map(index=>u["c"+index].value),settings.dayCeiling);
        atlasQuad.material=blend;renderer.setRenderTarget(target);renderer.render(atlasScene,atlasCamera);
        updateFixtureGlows(pack);
      }finally{
        renderer.setRenderTarget(previous,face,mip);
        for(let index=0;index<4;index++)u["t"+index].value=black;
      }
    },
    release(texture){texture.image?.close();texture.image=null;texture.dispose();},
    onCommit(){own.environmentPreset=null;blendLights(new Set([definition.id]));},
  }));
  packs.push(pack);
  const front=blend.uniforms.doorRect?doorwayRoom(definition):null;
  await pack.streamed.update(atlasSettings(definition,pack,front));
  if(state.ready)await warmShaders(own.model,target.texture);
  own.model.traverse(object=>{
    if(object.isMesh)for(const material of materialList(object.material)){
      if(material.userData.unbakedAccessory)continue;
      material.lightMap=target.texture;material.lightMapIntensity=Math.PI;material.needsUpdate=true;
    }
  });
  own.loaded=true;
}

const textures=new THREE.TextureLoader();
THREE.Cache.enabled=true;
const frameWork=createFrameQueue(),uploadedTextures=new WeakSet(),imageSources=new WeakMap();
async function uploadTexture(texture){
  if(uploadedTextures.has(texture))return;
  const lease=await sharedTextures.prepare(texture);
  try{await frameWork(()=>{
    if(uploadedTextures.has(texture))return;
    const image=texture.image;
    if(image&&typeof image==="object"){
      if(imageSources.has(image))texture.source=imageSources.get(image);
      else imageSources.set(image,texture.source);
    }
    renderer.initTexture(texture);uploadedTextures.add(texture);
  });lease?.track();}finally{lease?.release();}
}
async function warmRoomTextures(root,definition){
  const maps=new Set();
  root.traverse(object=>{
    if(object.isMesh)for(const material of materialList(object.material))
      for(const key of ["map","normalMap","roughnessMap","metalnessMap","aoMap","emissiveMap","alphaMap","bumpMap"])
        if(material[key])maps.add(material[key]);
  });
  for(const map of maps){await roomLoadBudget(definition);await uploadTexture(map);}
}
async function loadTexture(url){
  try{return await textures.loadAsync(url);}
  catch(error){throw new Error("Texture could not load: "+url,{cause:error});}
}
async function loadLightmap(url){
  try{
    const response=await fetch(url);
    if(!response.ok)throw Error("HTTP "+response.status);
    const bitmap=await createImageBitmap(await response.blob(),
      {imageOrientation:"none",premultiplyAlpha:"none",colorSpaceConversion:"none"});
    const texture=new THREE.Texture(bitmap);
    texture.flipY=false;texture.colorSpace=THREE.NoColorSpace;
    texture.minFilter=THREE.NearestFilter;texture.magFilter=THREE.NearestFilter;
    texture.generateMipmaps=false;texture.needsUpdate=true;
    return texture;
  }catch(error){throw new Error("Texture could not load: "+url,{cause:error});}
}
async function warmShaders(root,lightMap){
  const reflection=new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,type:THREE.HalfFloatType});
  const materials=new Map();
  root.traverse(object=>{
    if(object.isMesh)for(const material of materialList(object.material))
      materials.set(material,{lightMap:material.lightMap,envMap:material.envMap});
  });
  const environment=roomModels.get("F4-Living")?.environment;
  try{
    for(const env of environment?[undefined,environment]:[undefined])for(const target of [null,reflection]){
      const previous=renderer.getRenderTarget();
      const face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
      let pending;
      try{
        for(const material of materials.keys()){
          if(lightMap&&!material.userData.unbakedAccessory)material.lightMap=lightMap;
          if(env)material.envMap=env;
          material.needsUpdate=true;
        }
        renderer.setRenderTarget(target);pending=renderer.compileAsync(root,camera,scene);
      }finally{
        for(const [material,original] of materials){Object.assign(material,original);material.needsUpdate=true;}
        renderer.setRenderTarget(previous,face,mip);
      }
      await pending;
    }
  }finally{reflection.dispose();}
}
const atlasScene=new THREE.Scene();
const atlasCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const atlasQuad=new THREE.Mesh(new THREE.PlaneGeometry(2,2));
atlasScene.add(atlasQuad);
const packs=[], doorItems=[], controls=[], keys=new Set(), surfaceMaps={},roomModels=new Map(), nativeSeats=[];
const entryRooms=new Set(["F4-Living","F4-Dining","F4-Kitchen","F4-Landing","F4-Hall","F4-Open-lounge","F4-shell",
  "F5-shell","F5-Arrival-landing","F5-Home-theater"]);
const urgentRooms=new Set(),requestedRooms=new Map(),roomPrefetchFailures=new Set(),roomPrefetching=new Set(),pendingDoors=new WeakSet(),pendingPeople=new WeakSet();
let nativeEntry=false,lastRoomPrefetch=0,peopleField,entryOutsidePending=false;
const peopleFieldWarnings=new Set();
const WALK_RADIUS=.29;
let homes,street,typical;
// Two ways to begin: arriving on the street, or at home with "?start=home". Whoever arrives gets the street, the parking and the
// lift first; the home follows while he is on his way, and its front door opens once it is there.
const arriving=new URLSearchParams(location.search).get("start")!=="home";
let openHome;const homeOpened=new Promise(resolve=>{openHome=()=>{state.homeOpen=true;resolve();};});
const state={position:[9.7,5.35,0],yaw:-Math.PI/2,pitch:0,mode:"third",
  entered:false,homeOpen:false,menu:false,sitting:null,preset:"evening",fire:true,sound:false,
  mouseSpeed:1.2,avatar:null,size:1,flames:null,frameCount:0,seconds:0,ready:false};
let lastMovementAt=performance.now();
async function roomLoadBudget(definition){
  if(definition.template_id){await new Promise(resolve=>requestAnimationFrame(resolve));return;}
  while(state.entered&&state.homeOpen){
    if(requestedRooms.size?!requestedRooms.has(definition.id):
      roomPrefetching.size&&!roomPrefetching.has(definition.id)){
      await new Promise(resolve=>requestAnimationFrame(resolve));continue;
    }
    if(requestedRooms.has(definition.id)||urgentRooms.has(definition.id))return;
    const [x,y,z]=state.position,r=definition.rect;
    const own=Math.abs(z-definition.elevation)<2&&x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3];
    const idle=performance.now()-state.enteredAt>1000&&performance.now()-lastMovementAt>350&&
      !drag.size&&!keys.size&&!state.touchWalk.some(Boolean);
    if(!state.menu&&performance.now()-state.enteredAt>1000&&(own||idle))return;
    await new Promise(resolve=>requestAnimationFrame(resolve));
  }
}
async function backgroundLoadBudget(){
  while(state.entered&&(requestedRooms.size||roomPrefetching.size))
    await new Promise(resolve=>requestAnimationFrame(resolve));
}
function roomDistance(definition,position=state.position){
  const [x,y,z]=position,r=definition.rect;
  return Math.hypot(Math.max(r[0]-x,0,x-r[2]),Math.max(r[1]-y,0,y-r[3]),z-definition.elevation);
}
state.avatarYaw=state.yaw;
state.jump={height:0,velocity:0,active:false};
state.touchWalk=[0,0];
let metadata, noticeTimer, nearest, drag=new Map(), audio, currentEnvironment, ambience;
let theater,indian,core,family,watchman,glide=null;
const familyDetails=new Map();
let environmentRevision=0;
// The body of the person who is moved now. The others keep theirs in family.people: takeOff() and putOn() change it.
let bones=[],legs=[],footwearMeshes=[],recordedMotion,seatedGaze;
const OWN=["position","yaw","avatarYaw","pitch","sitting","seatApproach","avatarTransition","seatStandPending","jump",
  "avatar","size","visitorScale","pelvis","idlePelvisHeight","idlePelvisOffset","cameraGround"];
const takeOff=()=>({bones,legs,footwear:footwearMeshes,motion:recordedMotion,gaze:seatedGaze,hold:indian.hold,
  state:Object.fromEntries(OWN.map(key=>[key,state[key]]))});
function putOn(body){
  ({bones,legs,footwear:footwearMeshes,motion:recordedMotion,gaze:seatedGaze}=body);
  indian.hold=body.hold;Object.assign(state,body.state);indian.recliners.wear(state.avatar);
}
// Runs something as another person of the family.
function as(person,run){
  if(person===family.current){run(takeOff());return;}
  const mine=takeOff();putOn(person.body);
  try{run(person.body);}finally{person.body=takeOff();putOn(mine);}
}
const solidMeshes=[],cameraBounds=[],mirrorChecks=[];
let mirrorFrame=0,mirrorUpdatedFrame=-1,mirrorFrustumFrame=-1;
const mirrorFrustum=new THREE.Frustum(),mirrorProjection=new THREE.Matrix4();
const mirrorEye=new THREE.Vector3(),mirrorPoint=new THREE.Vector3(),mirrorNormal=new THREE.Vector3();
let mirrorDrawer=null;
const mirrorViews=[],mirrorRegion=new THREE.Box2(new THREE.Vector2(),new THREE.Vector2()),mirrorAim=new THREE.PerspectiveCamera(),mirrorPart=new THREE.Matrix4(),mirrorCorner=new THREE.Vector4();
// Where a mirror may be seen, as parts of its size from the middle, and after how many frames its last picture is too old to show.
const MIRROR_POINTS=[[0,0],[-.25,.25],[.25,-.25],[-.25,-.25],[.25,.25],[0,.46],[0,-.46],[-.46,0],[.46,0],[-.46,-.46],[.46,-.46],[-.4,.35],[.4,.35]],MIRROR_OLD=40;
const bakedAccessoryProbes=[];
let outside=null;
let outsideRequested=null,outsideRequest=0,outsideReveal=0,outsideFade=null;
let wallArtChecks=[];
const cast=new THREE.Raycaster();
const interactionWalls=[],interactionRay=new THREE.Ray(),interactionHit=new THREE.Vector3();
const v=(x,y,z)=>new THREE.Vector3(x,z,-y);
const materialList=material=>Array.isArray(material)?material:[material];
function notify(text,ms=5000){
  $("notice").textContent=text;$("notice").style.display="block";
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$("notice").style.display="none",ms);
}
function progress(value,text){$("loading").value=value;$("load-status").textContent=text;}
function basic(root,definition){
  root.traverse(obj=>{
    if(!obj.isMesh)return;
    const original=materialList(obj.material);
    if(original.some(material=>material.name.startsWith("IND "))){
      let light,room;
      for(let parent=obj;parent;parent=parent.parent){
        light??=parent.userData.light;room??=parent.userData.room;
      }
      const own=definition||roomModels.get(room)?.definition;
      if(!own?.id||room&&room!==own.id||!original.every(material=>material.name.startsWith("IND ")))
        throw Error("Indian furniture needs its owning room and unmixed source materials");
      for(const name of light?.warmRange!=null||light?.warmTint!=null?["_l0","_l1","_l2"]:["_l0","_l1"]){
        const attribute=obj.geometry.getAttribute(name);
        if(!attribute||attribute.itemSize!==4||!attribute.normalized||!(attribute.array instanceof Uint8Array))
          throw Error("Indian furniture needs normalized byte VEC4 vertex lighting: "+obj.name+"/"+name);
      }
      const preserved=original.map(material=>(roomModels.get(own.id)?.resources?.materials||indianMaterials).vertex(material,own.id,light));
      obj.material=preserved.length===1?preserved[0]:preserved;
      return;
    }
    const convert=m=>{
      const name=(m.name+" "+obj.name).toLowerCase(),
        metal=/metal|steel|knob|handle|hinge/.test(name),
        painted=metal&&/black|bbq/.test(name)&&Math.max(m.color.r,m.color.g,m.color.b)<.08,
        wood=/wood|timber|oak|walnut|wardrobe|f[45] door|dining chair/.test(name),
        suited=/toigo_male_suit/.test(name),
        cloth=suited||/linen|cloth|fabric|boucle/.test(name),
        glass=/glass|sliding|slider/.test(name),
        maps=metal&&!painted?surfaceMaps.metal:wood&&!glass?surfaceMaps.wood:cloth&&!suited?surfaceMaps.fabric:null;
      const tint=painted?new THREE.Color().setRGB(Math.max(.025,m.color.r),Math.max(.030,m.color.g),Math.max(.035,m.color.b)):m.color;
      const material=new THREE.MeshStandardMaterial({color:tint,map:maps?maps[0]:m.map,vertexColors:m.vertexColors,
        normalMap:maps?maps[1]:suited?surfaceMaps.fabric[1]:m.normalMap,
        roughnessMap:maps?maps[2]:suited?surfaceMaps.fabric[2]:m.roughnessMap,
        roughness:glass?.12:painted?.42:metal?.3:wood?.6:cloth?.9:m.roughness,metalness:metal&&!painted?.75:0,
        envMapIntensity:.8,emissive:m.emissive,emissiveMap:m.emissiveMap,emissiveIntensity:m.emissiveIntensity,
        transparent:glass||m.transparent,opacity:glass?.18:m.opacity,depthWrite:!glass,
        alphaTest:m.alphaTest,side:THREE.DoubleSide});
      material.name=m.name;
      const probe={value:new THREE.Color(0,0,0)},available={value:0};
      material.normalScale.setScalar(metal?.04:wood?.3:cloth?.22:1);
      if(obj.userData.familyMesh&&m.normalScale)material.normalScale.copy(m.normalScale);
      material.userData.roomProbe=probe;material.userData.roomProbeAvailable=available;
      material.onBeforeCompile=shader=>{
        shader.uniforms.bakedRoomIrradiance=probe;shader.uniforms.bakedRoomAvailable=available;
        shader.fragmentShader="uniform vec3 bakedRoomIrradiance;uniform float bakedRoomAvailable;\n"+shader.fragmentShader;
        const chunk=THREE.ShaderChunk.lights_fragment_maps;
        const diffuse="iblIrradiance += getIBLIrradiance( geometryNormal );";
        if(!chunk.includes(diffuse))throw Error("Baked object lighting is incompatible with this shader");
        shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_maps>",
          chunk.replace(diffuse,"iblIrradiance += getIBLIrradiance( geometryNormal ) * (1.0-bakedRoomAvailable);")+
          "\nirradiance += bakedRoomIrradiance * PI;\n");
        if(suited)shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",
          "#include <map_fragment>\n"+
          "float suitDarkness=1.0-smoothstep(0.04,0.16,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)));\n"+
          "diffuseColor.rgb+=vec3(0.035,0.045,0.065)*suitDarkness;\n");
      };
      material.customProgramCacheKey=()=>"baked-moving-object-diffuse-v2-"+Number(suited);
      return material;
    };
    obj.material=Array.isArray(obj.material)?obj.material.map(convert):convert(obj.material);
  });
}
function color(kelvin){
  if(kelvin===5500)return new THREE.Color(1,.97,.92);
  if(kelvin===1800)return new THREE.Color(1,.38,.09);
  return new THREE.Color(1,1.08,1.22);
}
function groupColor(definition,index){
  if(definition?.indian&&definition.id!=="terrace"&&state.preset==="day"&&index===0)
    return new THREE.Color(1,1,1);
  if(index===0&&state.preset==="night"&&moonlitRoom(definition))return new THREE.Color(.65,.78,1);
  return definition?.indian&&(index===1||index===2)?new THREE.Color(1,1,1):
    color(index===0?5500:index===3?1800:3000);
}
// false, true, or "beside" while a zone that is open to this one is lit.
function lampsOff(definition){
  const on=room=>{const disabled=packs.find(pack=>pack.name===room)?.disabled;return disabled==null?controls.find(c=>c.kind==="light"&&c.room===room)?.on:!disabled;};
  return on(definition.id)!==false?false:openNeighbours(definition.id).some(on)?"beside":true;
}
const roomShades=new Map();
function roomShade(definition){
  return indian?.shade?indian.shade(definition.blind_room||definition.room,definition.floor):0;
}
function doorwayRoom(definition){
  if(!definition?.doorway)return null;
  const front=roomModels.get(definition.doorway.room)?.definition;
  if(!front)throw Error("Missing room in front of the door: "+definition.id+"/"+definition.doorway.room);
  return front;
}
function blendLights(only=null){
  renderer.toneMappingExposure=state.preset==="day"?.75:1.2;
  scene.background.set({day:"#a0bac7",evening:"#4a4a68",night:"#10131f"}[state.preset]);
  if(!only)environmentRevision++;
  for(const pack of packs){
    const definition=roomModels.get(pack.name)?.definition;
    const u=pack.blend.uniforms,front=u.doorRect?doorwayRoom(definition):null;
    if(only&&!only.has(pack.name)&&!(front&&only.has(front.id)))continue;
    const shade=roomShade(definition),dark=lampsOff(definition);
    const settings=presetLightWeights(state.preset,state.fire,definition,dark,shade);
    roomShades.set(pack.name,shade);
    const ceiling=presetDayCeiling(state.preset,definition,shade,dark);
    if(pack.streamed){
      if(nativeOpenZones.has(pack.name)){
        if(retainedNativeRooms.has(pack.name))void updateNativeOpenLighting();
        continue;
      }
      pack.streamed.update(atlasSettings(definition,pack,front)).catch(error=>{
        console.error("Room lighting update failed",pack.name,error);
        notify("Lighting could not change. Choose the light setting again to retry. "+error.message,15000);
      });
      continue;
    }
    u.dayCeiling.value=ceiling;u.lampCeiling.value=presetLampCeiling(state.preset,dark);
    for(let i=0;i<4;i++)u["c"+i].value.copy(groupColor(definition,i))
      .multiplyScalar(settings[i]);
    if(front){
      const frontShade=roomShade(front),off=lampsOff(front);
      const frontSettings=presetLightWeights(state.preset,state.fire,front,off,frontShade);
      u.doorCeiling.value=presetDayCeiling(state.preset,front,frontShade,off);u.doorLampCeiling.value=presetLampCeiling(state.preset,off);
      for(let i=0;i<4;i++)u["d"+i].value.copy(groupColor(front,i)).multiplyScalar(frontSettings[i]);
    }
    (roomModels.get(pack.name)?.resources?.materials||indianMaterials).setWeights(pack.name,[0,1,2,3].map(i=>u["c"+i].value),ceiling);
    atlasQuad.material=pack.blend;
    renderer.setRenderTarget(pack.target);renderer.render(atlasScene,atlasCamera);
    renderer.setRenderTarget(null);
    updateFixtureGlows(pack);
  }
  for(const {mesh,definition} of bakedAccessoryProbes){
    if(only&&!only.has(definition.id))continue;
    const pack=packs.find(pack=>pack.name===definition.id);
    const dark=lampsOff(definition),settings=presetLightWeights(state.preset,state.fire,definition,dark,roomShade(definition));
    const irradiance=new THREE.Color(0,0,0);
    for(const [i,group] of ["day","lower","upper","fire"].entries()){
      const rgb=definition.irradiance[group],weight=pack?.blend.uniforms["c"+i].value||
        groupColor(definition,i).multiplyScalar(settings[i]);
      const factor=i===0?daylightScale([rgb[0]*weight.r,rgb[1]*weight.g,rgb[2]*weight.b],
        presetDayCeiling(state.preset,definition,roomShade(definition),dark)):1;
      irradiance.r+=rgb[0]*weight.r*factor;irradiance.g+=rgb[1]*weight.g*factor;irradiance.b+=rgb[2]*weight.b*factor;
    }
    for(const material of materialList(mesh.material)){
      material.userData.roomProbe.value.copy(irradiance);
      material.userData.roomProbeAvailable.value=1;
    }
  }
  indian?.lights();core?.lights();street?.lights();
  if(only)return;
  updateOutside();
  if(state.flames)state.flames.visible=state.fire;
  $("fire").checked=state.fire;
  document.querySelectorAll("[data-preset]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.preset===state.preset)));
}
function refreshBlindLights(){
  if(!indian?.shade)return;
  const changed=new Set(packs.filter(pack=>{
    const shade=roomShade(roomModels.get(pack.name).definition);
    return Math.abs(shade-(roomShades.get(pack.name)??0))>.0001;
  }).map(pack=>pack.name));
  if(changed.size)blendLights(changed);
}
async function loadSurfaces(){
  for(const name of nativeEntry?["wood","fabric","metal"]:["wood","fabric","stone","wall","metal","tile","parquet","marblefloor","tilefloor"]){
    const maps=await Promise.all(["albedo","normal","roughness"].map(async(kind)=>{
      const extension=["wood","parquet","marblefloor","tilefloor"].includes(name)?"jpg":"png";
      const map=await loadTexture(`./assets/surfaces/${name}-${kind}.${extension}`);
      map.flipY=false;
      map.wrapS=map.wrapT=THREE.RepeatWrapping;
      map.colorSpace=kind==="albedo"?THREE.SRGBColorSpace:THREE.NoColorSpace;
      if(name==="fabric")map.repeat.set(6,6);
      const metres={wood:1.83,stone:1.5,parquet:3.4,marblefloor:2,tilefloor:1.27}[name];
      if(metres)map.repeat.set(1/metres,1/metres);
      map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
      return map;
    }));
    surfaceMaps[name]=maps;
  }
  surfaceMaps.tread=surfaceMaps.wood.map(map=>{
    const rotated=map.clone();rotated.center.set(.5,.5);rotated.rotation=Math.PI/2;rotated.needsUpdate=true;return rotated;
  });
}
function replaceOuterGuards(model,definition){
  if(!definition.id.endsWith("shell"))return;
  const floor=definition.elevation,point=new THREE.Vector3();
  model.traverse(object=>{
    if(!object.isMesh||!materialList(object.material).some(m=>/^surface-(metal|glass)(\.\d+)?$/.test(m.name)))return;
    const geometry=object.geometry,positions=geometry.attributes.position,index=geometry.index;
    const count=index?index.count:positions.count,kept=[];
    for(let i=0;i<count;i+=3){
      const vertices=[];
      for(let j=0;j<3;j++)
        vertices.push(point.fromBufferAttribute(positions,index?index.getX(i+j):i+j)
          .applyMatrix4(object.matrixWorld).clone());
      const guard=vertices.every(p=>p.y>=floor-.001&&p.y<=floor+1.101)&&
        [p=>p.x<=.041,p=>p.x>=16.709,p=>p.z>=-.041,p=>p.z<=-10.609]
          .some(inside=>vertices.every(inside));
      if(!guard)for(let j=0;j<3;j++)kept.push(index?index.getX(i+j):i+j);
    }
    if(kept.length!==count)geometry.setIndex(kept);
  });
  if(definition.indian)return;
  const glass=new THREE.MeshPhysicalMaterial({color:"#d8f0f1",transparent:true,opacity:.12,
    roughness:.06,metalness:.05,depthWrite:false,side:THREE.DoubleSide,envMapIntensity:1.1});
  const rail=new THREE.MeshStandardMaterial({color:"#46515c",roughness:.25,metalness:.55});
  glass.userData.unbakedAccessory=true;rail.userData.unbakedAccessory=true;
  glass.userData.outerGuard=true;rail.userData.outerGuard=true;
  for(const [a,b] of [[[0,0],[0,10.65]],[[16.75,0],[16.75,10.65]],
    [[0,0],[16.75,0]],[[0,10.65],[16.75,10.65]]]){
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]),horizontal=a[1]===b[1];
    const panel=new THREE.Mesh(new THREE.BoxGeometry(horizontal?length:.012,1.05,horizontal?.012:length),glass);
    panel.position.copy(v((a[0]+b[0])/2,(a[1]+b[1])/2,floor+.55));model.add(panel);
    const top=new THREE.Mesh(new THREE.BoxGeometry(horizontal?length:.035,.035,horizontal?.035:length),rail);
    top.position.copy(v((a[0]+b[0])/2,(a[1]+b[1])/2,floor+1.1));model.add(top);
    const count=Math.ceil(length/1.8);
    for(let i=0;i<=count;i++){
      const post=new THREE.Mesh(new THREE.BoxGeometry(.035,1.1,.035),rail);
      post.position.copy(v(a[0]+(b[0]-a[0])*i/count,a[1]+(b[1]-a[1])*i/count,floor+.55));model.add(post);
    }
  }
}
function addRoomMirror(model,source,definition){
  const r=definition.rect,room=v((r[0]+r[2])/2,(r[1]+r[3])/2,definition.elevation+1.5);
  const basin=(roomModels.get(definition.id)?.floorPlan||metadata.layout.levels.find(level=>level.id===definition.floor)).furniture.find(item=>{
    if(item.type!=="basin")return false;
    const b=item.rect,x=(b[0]+b[2])/2,y=(b[1]+b[3])/2;
    return x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3];
  });
  const walls=(roomModels.get(definition.id)?.floorColliders||metadata.colliders).filter(c=>new RegExp("^"+definition.floor+" wall\\d").test(c.name))
    .map(c=>new THREE.Box3(v(c.rect[0],c.rect[3],c.z0),v(c.rect[2],c.rect[1],c.z1)));
  const geometry=roomMirror(source,basin,room,walls,{native:Boolean(definition.indian)});
  const mirror=new Reflector(geometry.surface||new THREE.PlaneGeometry(geometry.width,geometry.height),
    {textureWidth:1024,textureHeight:1024,clipBias:.003,color:0xbfc6ca,multisample:0});
  mirror.getRenderTarget().depthBuffer=false;
  mirrorDrawer||=new Reflector(new THREE.PlaneGeometry(1,1),{textureWidth:1024,textureHeight:1024,clipBias:.003,
    multisample:Math.min(4,renderer.capabilities.maxSamples)});
  mirror.position.copy(geometry.center);mirror.rotation.y=geometry.rotation;
  model.updateWorldMatrix(true,false);model.worldToLocal(mirror.position);
  roomModels.get(definition.id)?.resources?.root(mirror);
  ownTypicalResource(definition,mirror.getRenderTarget());
  const check={roomId:definition.id,room:definition.room,width:geometry.width,pieceWidth:geometry.pieceWidth,
    wallDistance:geometry.wallDistance,sourcePieces:geometry.pieces,sourceSpan:geometry.sourceSpan,
    coveredPieces:geometry.coveredPieces,clippedToWall:geometry.clippedToWall,
    deferredCovers:[],
    artwork:[],
    textureSize:1024,updates:0,outsideUpdates:0,lastUpdateFrame:-1,drawnSize:null,standIn:1,elevation:definition.elevation};
  mirrorChecks.push(check);
  mirror.name="Room mirror";mirror.material.userData.unbakedAccessory=true;
  // Other newly visible mirrors may wait one frame for the shared reflection budget.
  const target=renderer.getRenderTarget(),color=renderer.getClearColor(new THREE.Color()),alpha=renderer.getClearAlpha();
  try{
    renderer.setRenderTarget(mirror.getRenderTarget());renderer.setClearColor(0xbfc6ca,1);renderer.render(new THREE.Scene(),camera);
  }finally{renderer.setRenderTarget(target);renderer.setClearColor(color,alpha);}
  // The stand-in shows the room's stored reflection. It is on a layer of its own, which the captures of the rooms leave out.
  const stand=new THREE.Mesh(mirror.geometry,new THREE.MeshStandardMaterial({color:0xffffff,metalness:1,roughness:.12,
    emissive:0xffffff,emissiveIntensity:.12,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-4}));
  stand.name="Room mirror stand-in";stand.material.userData.unbakedAccessory=true;
  stand.layers.set(1);camera.layers.enable(1);mirrorAim.layers.enable(1);mirror.add(stand);
  const own={mirror,stand,check,room:roomModels.get(definition.id),at:-1,cover:1,point:0,shown:-9,unseen:-9,partly:false};
  mirrorViews.push(own);
  stand.onBeforeRender=(gl,world,view)=>{if(view===camera)own.shown=mirrorFrame;};
  mirror.onBeforeRender=function(gl,world,view,...args){
    if(view!==camera||mirrorUpdatedFrame===mirrorFrame)return;
    const p=state.position;
    const inside=p[0]>=r[0]&&p[0]<=r[2]&&p[1]>=r[1]&&p[1]<=r[3];
    this.getWorldPosition(mirrorPoint);
    const away=Math.hypot(p[0]-mirrorPoint.x,p[1]+mirrorPoint.z);
    if(Math.abs(p[2]-definition.elevation)>2||away>15||
      mirrorFrame-own.unseen<(inside?1:3)||
      own.at>=0&&(!state.ready||state.menu||mirrorFrame-own.at<(inside||own.partly?4:away>5?16:8)))return;
    view.getWorldPosition(mirrorEye);
    mirrorNormal.set(0,0,1).transformDirection(this.matrixWorld);
    if(mirrorPoint.sub(mirrorEye).dot(mirrorNormal)>=0)return;
    if(mirrorFrustumFrame!==mirrorFrame){
      mirrorProjection.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse);
      mirrorFrustum.setFromProjectionMatrix(mirrorProjection);mirrorFrustumFrame=mirrorFrame;
    }
    if(!mirrorSeen(own,geometry)){own.unseen=mirrorFrame;return;}
    mirrorUpdatedFrame=mirrorFrame;
    const visible=state.avatar?.visible,drawing=mirrorDrawer.getRenderTarget(),current=gl.getRenderTarget(),[wide,high]=aimAtMirror(own,view,gl.domElement,...inside?[1024,1.2]:[512,1.4]);
    if(state.avatar)state.avatar.visible=true;
    drawing.viewport.set(0,0,wide,high);
    try{
      mirrorDrawer.matrixWorld.copy(this.matrixWorld);this.visible=false;
      mirrorDrawer.onBeforeRender(gl,world,mirrorAim,...args);
      gl.copyTextureToTexture(drawing.texture,this.getRenderTarget().texture,mirrorRegion.set(mirrorRegion.min,mirrorRegion.max.set(wide,high)));
      this.material.uniforms.textureMatrix.value.copy(mirrorDrawer.material.uniforms.textureMatrix.value)
        .premultiply(mirrorPart.makeScale(wide/1024,high/1024,1));
      // The change from the stand-in to the real picture is soft only where somebody may have looked at the stand-in.
      if(own.shown!==mirrorFrame-1||own.unseen>mirrorFrame-5)own.cover=stand.material.opacity=0;
      own.at=mirrorFrame;
      check.updates++;if(!inside)check.outsideUpdates++;check.lastUpdateFrame=mirrorFrame;check.drawnSize=[wide,high];
    }
    finally{this.visible=true;gl.setRenderTarget(current);if(state.avatar)state.avatar.visible=visible;}
  };
  model.add(mirror);
  return geometry;
}
// Whether the camera at mirrorEye sees one of a mirror's points: at most four lines a frame, first to the point it saw last. Clear glass doesn't hide it.
function mirrorSeen(own,{width,height}){
  const world=own.mirror.matrixWorld,far=mirrorPoint.setFromMatrixPosition(world).distanceTo(mirrorEye)+Math.hypot(width,height)/2;
  let meshes=null,lines=0;
  for(let n=0;n<MIRROR_POINTS.length;n++){
    const k=(own.point+n)%MIRROR_POINTS.length,[x,y]=MIRROR_POINTS[k];
    if(!mirrorFrustum.containsPoint(mirrorPoint.set(x*width,y*height,0).applyMatrix4(world)))continue;
    if(lines++===4){own.point=k;return false;}
    if(!meshes){
      const all=solidsNear(mirrorEye,far),solid=all.map(mesh=>!materialList(mesh.material).every(m=>m.transparent&&m.opacity<.6||/clear glass/.test(m.name)));
      meshes=all.filter((mesh,i)=>solid[i]);meshes.balls=all.balls.filter((ball,i)=>solid[i]);
    }
    const distance=mirrorPoint.distanceTo(mirrorEye);
    cast.set(mirrorEye,mirrorPoint.sub(mirrorEye).normalize());
    if(solidDistance(.025,distance-.025,meshes)===Infinity){own.point=k;return true;}
  }
  return false;
}
// Turns mirrorAim to the part of the picture that a mirror fills, and a little more for the frames until its next picture. Gives the size to draw it in.
function aimAtMirror(own,view,screen,most,edge){
  const {mirror}=own;
  const {min,max}=mirror.geometry.boundingBox||(mirror.geometry.computeBoundingBox(),mirror.geometry.boundingBox);
  let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
  for(const x of [min.x,max.x])for(const y of [min.y,max.y]){
    const {x:a,y:b,w}=mirrorCorner.set(x,y,0,1).applyMatrix4(mirror.matrixWorld).applyMatrix4(view.matrixWorldInverse).applyMatrix4(view.projectionMatrix);
    if(w<view.near){x0=y0=-2;x1=y1=2;break;}
    x0=Math.min(x0,a/w);x1=Math.max(x1,a/w);y0=Math.min(y0,b/w);y1=Math.max(y1,b/w);
  }
  const room=.02+.02*Math.max(x1-x0,y1-y0);
  own.partly=Math.max(-x0,x1,-y0,y1)>edge;
  x0=Math.max(-edge,x0-room);x1=Math.min(edge,x1+room);y0=Math.max(-edge,y0-room);y1=Math.min(edge,y1+room);
  // The mirrored camera sees left and right exchanged.
  mirrorPart.set(2/(x1-x0),0,0,(x1+x0)/(x1-x0),0,2/(y1-y0),0,-(y1+y0)/(y1-y0),0,0,1,0,0,0,0,1);
  mirrorAim.projectionMatrix.multiplyMatrices(mirrorPart,view.projectionMatrix);
  mirrorAim.matrixWorld.copy(view.matrixWorld);mirrorAim.near=view.near;mirrorAim.far=view.far;
  const pixels=(part,all)=>Math.round(THREE.MathUtils.clamp(part/2*all,64,most));
  return [pixels(x1-x0,screen.width),pixels(y1-y0,screen.height)];
}
// Once a frame, before the picture is drawn: how much of each mirror its stand-in covers, and what the stand-in reflects.
function updateMirrors(dt){
  mirrorFrame++;
  for(const own of [...mirrorViews]){
    if(!mirrorChecks.includes(own.check)){mirrorViews.splice(mirrorViews.indexOf(own),1);continue;}
    if(Math.abs(own.check.elevation-state.position[2])>5)continue;
    const {stand:{material},stand,room}=own;
    if(own.at>=0&&(state.menu||!state.ready))own.at++;
    const old=own.at<0||mirrorFrame-own.at>MIRROR_OLD;
    own.check.standIn=own.cover=THREE.MathUtils.clamp(own.cover+(old?4:-4)*dt,0,1);
    material.opacity=own.cover;stand.visible=own.cover>0;
    if(!stand.visible)continue;
    // Without a stored reflection of its own room yet, that of the nearest room serves.
    const {x,y,z}=mirrorPoint.setFromMatrixPosition(own.mirror.matrixWorld),place=[x,-z,y-1.5];
    const from=room?.environment?room:[...roomModels.values()].filter(other=>other.environment)
      .sort((a,b)=>roomDistance(a.definition,place)-roomDistance(b.definition,place))[0];
    if(material.envMap!==(from?.environment||null)){material.envMap=from?.environment||null;material.needsUpdate=true;}
    material.emissiveIntensity=material.envMap?0:.12;
  }
}
async function loadModel(definition){
  const own=roomModels.get(definition.id);
  if(!own)throw Error("Missing room descriptor: "+definition.id);
  return cachedRoomLoad(own,"modelLoading",()=>performLoadModel(definition,own));
}
async function performLoadModel(definition,own){
  const url=definition.model||`./assets/${definition.id}.glb`;
  const model=await retryRoomAsset(()=>(definition.indian?(own.resources?.pack||indianPack).loader:loader).loadAsync(url),url);
  own.resources?.root(model.scene);placeTypicalRoomModel(model.scene,definition);
  model.scene.updateMatrixWorld(true);
  replaceOuterGuards(model.scene,definition);
  if(definition.clay){
    model.scene.traverse(obj=>{
      if(obj.isMesh){
        const glass=obj.material.name.includes("glass");
        obj.material=new THREE.MeshBasicMaterial({color:"#b9b7b2",transparent:glass,opacity:glass?.06:1,
          depthWrite:!glass,side:THREE.DoubleSide});
        (roomModels.get(definition.id)?.floorSolids||solidMeshes).push(obj);
      }
    });
    own.model.add(model.scene);own.modelReady=true;own.model.visible=true;own.presented=true;
    return;
  }
  const fallbackPalette={
    "Master bed":["#efd8cf",[.46,.11,.085]],"Bed 2":["#e6edda",[.16,.30,.19]],
    "Bed 3":["#dddaf0",[.45,.27,.06]],"Living":["#fff2df",[.22,.012,.055]],
    "Dining":["#e5e9ed",[.20,.035,.013]],"Kitchen":["#d9e6e8",null],
    "Upper bedroom":["#d6e4ec",[.095,.22,.30]],"Home theater":["#71667d",[.25,.02,.025]],
    "Master bath":["#cbdde0",null],"Bath 2":["#d8d4e7",null],"Common WC":["#e8d8c5",null],"Bathroom":["#cbdde0",null],
  }[definition.room];
  const style=metadata.layout.appearance?.[definition.room];
  const palette=style?[style.wall,style.upholstery]:fallbackPalette;
  const mirrors=[];
  model.scene.traverse(obj=>{
    if(!obj.isMesh||materialList(obj.material).every(m=>m.userData.unbakedAccessory))return;
    const original=materialList(obj.material);
    if(original.some(material=>material.name.startsWith("IND "))){
      if(!original.every(material=>material.name.startsWith("IND ")))
        throw Error("Mixed Indian and legacy materials must export as separate primitives: "+definition.id);
      if(original.every(material=>/^IND mirror(?: |$)/.test(material.name))){
        mirrors.push(addRoomMirror(model.scene,obj,definition));obj.visible=false;return;
      }
      const preserved=original.map(material=>(own.resources?.materials||indianMaterials).baked(material,definition.id));
      obj.material=preserved.length===1?preserved[0]:preserved;
      (roomModels.get(definition.id)?.floorSolids||solidMeshes).push(obj);
      return;
    }
    const clothVertices=new Set();
    const name=obj.material.name.replace("surface-","").replace(/\.\d+$/,"");
    if(name==="mirror"){
      mirrors.push(addRoomMirror(model.scene,obj,definition));
      obj.visible=false;
      return;
    }
    const maps=name==="wood"&&definition.id.endsWith("shell")?surfaceMaps.tread:surfaceMaps[name]||surfaceMaps.wall;
    obj.material=new THREE.MeshStandardMaterial({vertexColors:true,map:maps[0],
      normalMap:maps[1],roughnessMap:maps[2],roughness:1,
      metalness:name==="metal"?.75:0,envMapIntensity:.7,
      side:name==="fabric"||name==="glass"?THREE.DoubleSide:THREE.FrontSide});
    obj.material.normalScale.setScalar({wall:.08,fabric:.22,wood:.3,metal:.04,tile:.12,stone:.015}[name]||.15);
    if(name==="glass"){
      obj.material.map=null;obj.material.normalMap=null;obj.material.roughnessMap=null;
      obj.material.roughness=.08;obj.material.transparent=true;obj.material.opacity=.06;obj.material.depthWrite=false;
    }
    if(name==="mirror"||name==="ceramic"){
      obj.material.map=null;obj.material.normalMap=null;obj.material.roughnessMap=null;
      obj.material.roughness=name==="mirror"?.02:.18;
      obj.material.metalness=name==="mirror"?1:0;
      if(name==="mirror"){obj.material.vertexColors=false;obj.material.color.set("#ffffff");}
    }
    if(name==="glow"){
      obj.material.map=null;obj.material.normalMap=null;obj.material.roughnessMap=null;
      obj.material.emissive.setRGB(1,.76,.49);obj.material.emissiveIntensity=.65;
      obj.material.userData.fixtureGlow=true;
    }
    const wallPalettes=name!=="wall"?[]:definition.id.endsWith("shell")?
      metadata.layout.levels.find(level=>level.id===definition.floor).rooms
        .filter(room=>metadata.layout.appearance?.[room.name]?.wall).map(room=>({
          rect:new THREE.Vector4(...room.rect),color:new THREE.Color(metadata.layout.appearance[room.name].wall)})):
      palette?.[0]?[{rect:new THREE.Vector4(...definition.rect),color:new THREE.Color(palette[0])}]:[];
    if(palette?.[1]&&(name==="fabric"||name==="wall")){
      const colors=obj.geometry.attributes.color;
      if(colors){
        for(let i=0;i<colors.count;i++){
          const teal=Math.abs(colors.getX(i)-.025)<.006&&Math.abs(colors.getY(i)-.30)<.006;
          const indigo=Math.abs(colors.getX(i)-.045)<.006&&Math.abs(colors.getY(i)-.08)<.006;
          if(teal||indigo){clothVertices.add(i);colors.setXYZ(i,...palette[1]);}
        }
        colors.needsUpdate=true;
      }
    }
    obj.material.onBeforeCompile=shader=>{
      const chunk=THREE.ShaderChunk.lights_fragment_maps;
      const diffuse="iblIrradiance += getIBLIrradiance( geometryNormal );";
      if(!chunk.includes(diffuse)||!shader.fragmentShader.includes("#include <lights_fragment_maps>")){
        throw Error("The installed shader no longer supports separate baked diffuse and reflections");
      }
      shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_maps>",chunk.replace(diffuse,""));
      if(wallPalettes.length){
        shader.uniforms.roomRects={value:wallPalettes.map(room=>room.rect)};
        shader.uniforms.roomColors={value:wallPalettes.map(room=>room.color)};
        // MSAA pixel centers outside a wall triangle must not lose its room color.
        const varyings="centroid varying vec3 roomWorldPosition;centroid varying vec3 roomWorldNormal;\n";
        shader.vertexShader=varyings+shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\nroomWorldPosition=(modelMatrix*vec4(transformed,1.)).xyz;roomWorldNormal=normalize(mat3(modelMatrix)*normal);");
        shader.fragmentShader=varyings+
          `uniform vec4 roomRects[${wallPalettes.length}];uniform vec3 roomColors[${wallPalettes.length}];\n`+
          shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
            vec2 roomPoint=vec2(roomWorldPosition.x+roomWorldNormal.x*.04,-roomWorldPosition.z-roomWorldNormal.z*.04);
            if(abs(roomWorldNormal.y)<.4)for(int i=0;i<${wallPalettes.length};i++){
              vec4 bounds=roomRects[i];
              if(roomPoint.x>bounds.x-.001&&roomPoint.y>bounds.y-.001&&roomPoint.x<bounds.z+.001&&roomPoint.y<bounds.w+.001){
                diffuseColor.rgb*=roomColors[i];break;
              }
            }`);
      }
    };
    obj.material.customProgramCacheKey=()=>"baked-diffuse-static-reflections-v4-centroid-palettes-"+wallPalettes.length;
    if(name==="wall"&&clothVertices.size){
      const geometry=obj.geometry,indices=geometry.index?.array||Array.from({length:geometry.attributes.position.count},(_,i)=>i);
      const cloth=[],other=[];
      for(let i=0;i<indices.length;i+=3){
        const target=[indices[i],indices[i+1],indices[i+2]].every(v=>clothVertices.has(v))?cloth:other;
        target.push(indices[i],indices[i+1],indices[i+2]);
      }
      const fabric=obj.material.clone();fabric.color.set("#ffffff");
      [fabric.map,fabric.normalMap,fabric.roughnessMap]=surfaceMaps.fabric;
      fabric.normalScale.setScalar(.22);
      fabric.onBeforeCompile=obj.material.onBeforeCompile;fabric.customProgramCacheKey=obj.material.customProgramCacheKey;
      geometry.setIndex([...other,...cloth]);geometry.clearGroups();
      if(other.length)geometry.addGroup(0,other.length,0);
      geometry.addGroup(other.length,cloth.length,1);obj.material=[obj.material,fabric];
    }
    if(name==="metal"){
      const geometry=obj.geometry,colors=geometry.attributes.color,indices=geometry.index?.array;
      if(colors&&indices){
        const paint=[],bare=[],vertices=new Set();
        for(let i=0;i<indices.length;i+=3){
          const ids=[indices[i],indices[i+1],indices[i+2]];
          const dark=ids.every(j=>Math.max(colors.getX(j),colors.getY(j),colors.getZ(j))<.04);
          (dark?paint:bare).push(...ids);
          if(dark)for(const j of ids)vertices.add(j);
        }
        if(paint.length){
          for(const j of vertices)colors.setXYZ(j,Math.max(.025,colors.getX(j)),Math.max(.030,colors.getY(j)),Math.max(.035,colors.getZ(j)));
          colors.needsUpdate=true;
          const finish=obj.material.clone();finish.metalness=0;finish.roughness=.42;
          finish.map=null;finish.normalMap=null;finish.roughnessMap=null;
          finish.onBeforeCompile=obj.material.onBeforeCompile;
          finish.customProgramCacheKey=obj.material.customProgramCacheKey;
          geometry.setIndex([...bare,...paint]);geometry.clearGroups();
          if(bare.length)geometry.addGroup(0,bare.length,0);
          geometry.addGroup(bare.length,paint.length,1);obj.material=[obj.material,finish];
        }
      }
    }
    if(name==="tile"){
          const geometry=obj.geometry,indices=geometry.index?.array||Array.from({length:geometry.attributes.position.count},(_,i)=>i);
          const floor=[],other=[],point=new THREE.Vector3(),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
          for(let i=0;i<indices.length;i+=3){
            const points=[a,b,c];
            for(let j=0;j<3;j++)points[j].fromBufferAttribute(geometry.attributes.position,indices[i+j]).applyMatrix4(obj.matrixWorld);
            const normal=point.subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).normalize();
            const top=normal.y>.8&&points.every(p=>Math.abs(p.y-definition.elevation)<.02);
            (top?floor:other).push(indices[i],indices[i+1],indices[i+2]);
          }
          if(floor.length){
            const finish=style?.floor||(/bed|Living|Dining|theater/i.test(definition.room)?"parquet":
              /bath|WC/i.test(definition.room)?"marblefloor":"tilefloor");
            const maps=surfaceMaps[finish],floorMaterial=obj.material.clone();
            floorMaterial.vertexColors=false;floorMaterial.color.set("#ffffff");floorMaterial.map=maps[0];
            floorMaterial.normalMap=maps[1];floorMaterial.roughnessMap=maps[2];floorMaterial.roughness=1;
            floorMaterial.normalScale.setScalar(.3);
            floorMaterial.onBeforeCompile=obj.material.onBeforeCompile;
            floorMaterial.customProgramCacheKey=obj.material.customProgramCacheKey;
            geometry.setIndex([...other,...floor]);geometry.clearGroups();
            if(other.length)geometry.addGroup(0,other.length,0);
            geometry.addGroup(other.length,floor.length,1);
            obj.material=[obj.material,floorMaterial];
          }
    }
    obj.userData.surface=name;
    (roomModels.get(definition.id)?.floorSolids||solidMeshes).push(obj);
  });
  for(const mirror of mirrors)trimMirrorBackings(model.scene,mirror);
  if(definition.floor==="F5"){
    for(const {mesh,center} of lowerFacingCeilings(model.scene,definition.elevation)){
      const own=metadata.pack_manifest.find(pack=>pack.floor==="F4"&&!pack.id.endsWith("shell")&&
        center.x>=pack.rect[0]&&center.x<=pack.rect[2]&&-center.z>=pack.rect[1]&&-center.z<=pack.rect[3])||
        metadata.pack_manifest.find(pack=>pack.id==="F4-shell");
      if(!own?.irradiance)throw Error("Missing lower-floor ceiling irradiance");
      basic(mesh);
      for(const material of materialList(mesh.material)){
        material.userData.unbakedAccessory=true;material.normalScale.setScalar(.12);
        material.map=surfaceMaps.wall[0];material.normalMap=surfaceMaps.wall[1];material.roughnessMap=surfaceMaps.wall[2];
      }
      bakedAccessoryProbes.push({mesh,definition:own});
      (roomModels.get(definition.id)?.floorSolids||solidMeshes).push(mesh);
    }
  }
  if(definition.id==="F4-Dining"&&!definition.indian)replaceDiningGlasses(model.scene);
  await warmRoomTextures(model.scene,definition);
  own.model.add(model.scene);own.modelReady=true;
}
async function loadIndianRoom(definition){
  if(!definition.indian)return;
  const own=roomModels.get(definition.id);
  if(!own||!definition.furniture_model)
    throw Error("Indian room has no furniture export: "+definition.id);
  return cachedRoomLoad(own,"furnitureLoading",async()=>{
    const loaded=await retryRoomAsset(()=>(own.resources?.pack||indianPack).loader.loadAsync(definition.furniture_model),definition.furniture_model);
    own.resources?.root(loaded.scene);placeTypicalRoomModel(loaded.scene,definition);
    loaded.scene.updateMatrixWorld(true);
    let meshes=0;
    loaded.scene.traverse(object=>{
      if(!object.isMesh)return;
      let room;
      for(let parent=object;parent;parent=parent.parent)room??=parent.userData.room;
      if(room!==definition.id)throw Error("Indian furniture is assigned to the wrong room: "+object.name);
      meshes++;
    });
    if(!meshes)throw Error("Indian furniture export is empty: "+definition.id);
    await warmRoomTextures(loaded.scene,definition);
    basic(loaded.scene,definition);
    loaded.scene.traverse(object=>{
      if(object.isMesh&&materialList(object.material).every(material=>/^IND mirror(?: |$)/.test(material.name))){
        addRoomMirror(own.model,object,definition);object.visible=false;
      }
    });
    loaded.scene.visible=!state.homeOpen;
    own.furniture=loaded.scene;
    own.model.add(loaded.scene);
    loaded.scene.traverse(object=>{if(object.isMesh)(roomModels.get(definition.id)?.floorSolids||solidMeshes).push(object);});
    own.environmentPreset=null;
    blendLights(new Set([definition.id]));
    if(state.ready&&!definition.template_id)indexSolids();
  });
}
async function loadIndianFurniture(){
  const definitions=metadata.pack_manifest.filter(pack=>pack.indian);
  for(const definition of definitions.filter(pack=>pack.id==="F4-Living"))await loadIndianRoom(definition);
  if(definitions.length===1&&definitions[0].id==="F4-Living"){
    // The frozen visual pilot has four moving pieces, not the complete interaction list.
    const moving=await indianPack.loader.loadAsync("./indian-pack/rooms/F4-indian-moving.glb");
    const pieces=[...moving.scene.children];
    if(pieces.length!==4||pieces.some(object=>object.userData.room!=="F4-Living"))
      throw Error("The Living visual pilot requires its matching four-node moving export");
    basic(moving.scene);
    for(const object of pieces)roomModels.get("F4-Living").model.add(object);
  }
  if(definitions.length)blendLights(new Set(definitions.map(pack=>pack.id)));
}
function replaceDiningGlasses(model){
  const centres=[8.48,9.48].flatMap(x=>[1.63,2.23].map(y=>[x,y]));
  const point=new THREE.Vector3(),centre=new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverse(object=>{
    if(!object.isMesh)return;
    const geometry=object.geometry,positions=geometry.getAttribute("position"),index=geometry.getIndex(),kept=[];
    const count=index?index.count:positions.count;
    for(let i=0;i<count;i+=3){
      centre.set(0,0,0);
      for(let j=0;j<3;j++){
        point.fromBufferAttribute(positions,index?index.getX(i+j):i+j).applyMatrix4(object.matrixWorld);
        centre.add(point);
      }
      centre.multiplyScalar(1/3);
      const glass=centre.y>=.821&&centre.y<=1.106&&centres.some(([x,y])=>
        Math.abs(centre.x-x)<.047&&Math.abs(centre.z+y)<.047);
      if(!glass)for(let j=0;j<3;j++)kept.push(index?index.getX(i+j):i+j);
    }
    if(kept.length!==count)geometry.setIndex(kept);
  });
  const glass=new THREE.MeshStandardMaterial({color:"#c8e6ef",roughness:.045,
    transparent:true,opacity:.2,depthWrite:false,blending:THREE.NormalBlending,
    envMapIntensity:1.3,side:THREE.DoubleSide});
  glass.userData.unbakedAccessory=true;
  const rim=glass.clone();rim.opacity=.28;rim.envMapIntensity=2.2;
  rim.userData.unbakedAccessory=true;
  const bowl=new THREE.LatheGeometry([[.003,0],[.016,.008],[.034,.03],[.043,.067],[.041,.106]]
    .map(([x,y])=>new THREE.Vector2(x,y)),32);
  const parts=[[new THREE.CylinderGeometry(.035,.035,.003,24),.827,glass],
    [new THREE.CylinderGeometry(.003,.003,.172,12),.913,glass],
    [bowl,1,glass],[new THREE.TorusGeometry(.041,.0012,6,32),1.106,rim]];
  for(const [geometry,height,material] of parts){
    const instances=new THREE.InstancedMesh(geometry,material,centres.length),dummy=new THREE.Object3D();
    instances.name="Clear dining wine glasses";
    for(const [i,[x,y]] of centres.entries()){
      dummy.position.set(x,height,-y);dummy.rotation.set(geometry.type==="TorusGeometry"?Math.PI/2:0,0,0);
      dummy.updateMatrix();instances.setMatrixAt(i,dummy.matrix);
    }
    model.add(instances);
  }
}
function loadPack(definition){
  const room=roomModels.get(definition.id);
  return cachedRoomLoad(room,"loading",async()=>{
    await roomLoadBudget(definition);
    const inputs=await Promise.allSettled([loadModel(definition),loadIndianRoom(definition),loadPackTextures(definition)]);
    const failed=inputs.find(result=>result.status==="rejected");
    if(failed){
      if(inputs[2].status==="fulfilled")disposeLightmaps(inputs[2].value);
      throw failed.reason;
    }
    await roomLoadBudget(definition);
    await performLoadPack(definition,false,false,inputs[2].value);
    if(room.furniture&&!room.furniture.visible){
      room.furniture.visible=true;
    }
    room.environmentPreset=null;
    room.model.visible=true;room.presented=true;
    if(state.ready&&!definition.template_id)indexSolids();
    freshPlan();
  });
}
// The first plan of what is hidden is worked out while most of the duplex is still on its way, and what isn't there yet
// can't hide anything. When its last room is in, the plan is worked out once more, from what is really there.
let planIsFresh=false;
async function freshPlan(){
  if(planIsFresh||!roomCulling||!metadata.pack_manifest.every(pack=>roomModels.get(pack.id)?.presented))return;
  planIsFresh=true;
  try{
    const {measureScene}=await import("./stage3/room-culling.mjs");
    await measureScene({scene,metadata,doors:doorItems}).catch(error=>console.warn("The home is measured in one go:",error));
    roomCulling.refresh();
  }catch(error){console.warn("The first plan of hidden rooms is kept:",error);}
}
function disposeLightmaps(textures){
  for(const texture of textures){
    const release=typicalLightmapReleases.get(texture);
    if(release)release();else{texture.image?.close();texture.dispose();}
  }
}
async function loadPackTextures(){return [];}
async function performLoadPack(definition,preview=false,entry=false){
  if(definition.template_id)return performTransientPack(definition,preview,entry);
  return performNativeTransientPack(definition,preview,entry);
}
function setRoomEnvironment(room,texture){
  room.environment=texture;room.environmentPreset=environmentKey(room);
  room.model.traverse(obj=>{if(obj.isMesh)for(const m of materialList(obj.material)){m.envMap=texture;m.needsUpdate=true;}});
  currentEnvironment=null;
}
function shareLandingEnvironment(shell,landing){
  shell.environmentTarget?.dispose();shell.environmentTarget=null;
  setRoomEnvironment(shell,landing.environment);
}
const shellLandings={"F4-shell":"F4-Landing","F5-shell":"F5-Arrival-landing"};
let reflectionJob=null;
function startReflection(definition){
  const room=roomModels.get(definition.id);if(!room||definition.clay)return;
  const r=definition.rect;
  const place=(definition.id==="terrace"?terraceProbePlace():null)||
    places.find(p=>p.roomKey===definition.room&&p.label.startsWith(definition.floor+" / "))||
    (definition.id==="terrace"||definition.id==="F5-shell"?places.find(p=>p.label==="Terrace / gazebo"):null);
  const center=place?v(place.position[0],place.position[1],definition.elevation+1.5):
    definition.id==="F4-shell"?v(1,5.35,1.5):v((r[0]+r[2])/2,(r[1]+r[3])/2,definition.elevation+1.5);
  const cube=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
  const capture=new THREE.CubeCamera(.05,150,cube);capture.position.copy(center);
  return {room,cube,capture,face:0,key:environmentKey(room),revision:environmentRevision};
}
function stepReflection(job){
  const {room,capture}=job;
  const visitors=new Map();
  scene.traverse(object=>{
    if(object===state.avatar||object.userData.reflectionVisitor)visitors.set(object,object.visible);
  });
  const intensities=new Map();
  room.model.traverse(obj=>{if(obj.isMesh)for(const material of materialList(obj.material)){
    if(!intensities.has(material))intensities.set(material,material.envMapIntensity);
    material.envMapIntensity=0;
  }});
  try{
    for(const visitor of visitors.keys())visitor.visible=false;
    renderCubeFace(renderer,scene,capture,job.face++);
  }finally{
    for(const [visitor,visible] of visitors)visitor.visible=visible;
    for(const [material,intensity] of intensities)material.envMapIntensity=intensity;
  }
}
function finishReflection(job){
  const {room,cube}=job;
  const pmrem=new THREE.PMREMGenerator(renderer);
  const environment=pmrem.fromCubemap(cleanCube(cube).texture);
  room.environmentTarget?.dispose();room.environmentTarget=environment;
  setRoomEnvironment(room,environment.texture);
  room.environmentPreset=job.key;
  for(const [shellId,landingId] of Object.entries(shellLandings)){
    const shell=roomModels.get(shellId);
    if(room.definition.id===landingId&&shell?.definition.indian)shareLandingEnvironment(shell,room);
  }
  cube.dispose();pmrem.dispose();
}
function bakeReflection(definition){
  const landing=definition.indian&&roomModels.get(shellLandings[definition.id]);
  if(landing){
    if(!landing.environment||landing.environmentPreset!==environmentKey(landing))bakeReflection(landing.definition);
    shareLandingEnvironment(roomModels.get(definition.id),landing);return;
  }
  const job=startReflection(definition);if(!job)return;
  for(let face=0;face<6;face++)stepReflection(job);
  finishReflection(job);
}
function environmentFor(x,y,z){
  const floor=floorOf(z);
  return [...roomModels.values()].find(r=>(r.loaded||r.environment)&&r.definition.floor===floor&&
    !r.definition.id.endsWith("shell")&&r.definition.id!=="terrace"&&
    x>=r.definition.rect[0]&&y>=r.definition.rect[1]&&x<=r.definition.rect[2]&&y<=r.definition.rect[3])||
    roomModels.get(floor==="F5"?"terrace":floor+"-shell")||roomModels.get("F4-shell");
}
function hasRoomLight(room){
  return ["day","lower","upper","fire"].some(group=>{
    const rgb=room?.definition.irradiance?.[group];
    return Array.isArray(rgb)&&rgb.length===3&&rgb.every(Number.isFinite);
  });
}
function personLightRoom(position){
  const candidates=[...roomModels.values()].filter(room=>room.definition.rect&&!room.definition.clay)
    .sort((a,b)=>roomDistance(a.definition,position)-roomDistance(b.definition,position)||
      Number(a.definition.id.endsWith("shell"))-Number(b.definition.id.endsWith("shell")));
  const own=core?.room(position)||street?.room(position)||candidates[0];
  if(hasRoomLight(own))return own;
  const fallback=candidates.find(hasRoomLight);
  if(!fallback)throw Error("No authored room light is available for the visitor");
  const key="missing-light:"+own?.definition.id;
  if(!peopleFieldWarnings.has(key)){
    peopleFieldWarnings.add(key);
    console.warn("Person's room light is unavailable; using the nearest authored room.",own?.definition.id,fallback.definition.id);
  }
  return fallback;
}
function roomProbeWeights(own){
  const pack=packs.find(p=>p.name===own.definition.id);
  if(pack)return [0,1,2,3].map(i=>pack.blend.uniforms["c"+i].value);
  if(own.weights)return own.weights;
  const definition=own.definition,shade=roomShade(definition);
  return presetLightWeights(state.preset,state.fire,definition,lampsOff(definition),shade)
    .map((weight,i)=>groupColor(definition,i).multiplyScalar(weight));
}
let lightPerson=null;
function applyEnvironment(){
  if(!state.avatar)return;
  const room=core?.room()||street?.room()||environmentFor(...state.position);
  const nearestEnvironment=position=>[...roomModels.values()].filter(r=>r.environment)
    .sort((a,b)=>roomDistance(a.definition,position)-roomDistance(b.definition,position))[0]?.environment;
  const environment=room?.environment||nearestEnvironment(state.position)||null;
  currentEnvironment=environment;
  const probes=new Map();
  const set=(object,own,environment,person=false)=>{
    const center=object.getWorldPosition(new THREE.Vector3()),pit=metadata.layout.amenities.firepit.center;
    const size=person?family.people.find(p=>p.body.state.avatar===object)?.body.state.size??1:1;
    const point=[center.x,center.y+1.4*size,center.z];
    const sample=person&&peopleField?.sample(own.definition.id,point,(from,to)=>
      clearView([from[0],-from[2],from[1]],[to[0],-to[2],to[1]]));
    if(person&&peopleField?.has(own.definition.id)&&!sample&&!peopleFieldWarnings.has(own.definition.id)){
      peopleFieldWarnings.add(own.definition.id);
      console.warn("No visible people-light probe at this position; retaining room-mean lighting.",own.definition.id,point);
    }
    const fire=own.definition.id==="terrace"?.35*Math.max(0,1-Math.hypot(center.x-pit[0],-center.z-pit[1])/3):1;
    const probeKey=own.definition.id+"/"+fire.toFixed(2)+(sample?"/"+point.map(n=>n.toFixed(3)).join("/"):"");
    if(!probes.has(probeKey)){
      const mean=new THREE.Color(0,0,0),weights=roomProbeWeights(own);
      for(const [i,group] of ["day","lower","upper","fire"].entries()){
        const rgb=sample?.[group]||own.definition.irradiance?.[group],weight=weights[i];
        const factor=i===3?fire:i===0&&rgb&&weight?
          daylightScale([rgb[0]*weight.r,rgb[1]*weight.g,rgb[2]*weight.b],
            presetDayCeiling(state.preset,own.definition,roomShade(own.definition),lampsOff(own.definition))):1;
        if(rgb&&weight){mean.r+=rgb[0]*weight.r*factor;mean.g+=rgb[1]*weight.g*factor;mean.b+=rgb[2]*weight.b*factor;}
      }
      probes.set(probeKey,mean);
    }
    object.traverse(obj=>{if(obj.isMesh)for(const m of materialList(obj.material)){
      if(m.envMap!==environment){m.envMap=environment;m.needsUpdate=true;}
      if(m.userData.roomProbe){
        m.userData.roomProbe.value.copy(probes.get(probeKey));
        m.userData.roomProbeAvailable.value=Object.keys(own.definition.irradiance||{}).length?1:0;
      }
    }});
  };
  lightPerson=set;
  set(state.avatar,personLightRoom(state.position),environment,true);
  for(const {avatar,position} of family?.others()||[]){
    const own=personLightRoom(position);
    set(avatar,own,own.environment||nearestEnvironment(position)||environment,true);
  }
  for(const item of doorItems){
    const r=item.rect,x=(r[0]+r[2])/2,y=(r[1]+r[3])/2;
    const candidates=[...roomModels.values()].filter(p=>p.loaded&&p.definition.floor===item.floor&&
      !p.definition.id.endsWith("shell")&&p.definition.id!=="terrace");
    const distance=p=>{const a=p.definition.rect;return Math.hypot(x-THREE.MathUtils.clamp(x,a[0],a[2]),y-THREE.MathUtils.clamp(y,a[1],a[3]));};
    const own=indian.room(item)||candidates.sort((a,b)=>distance(a)-distance(b))[0]||
      environmentFor(x,y,floorZ(item.floor));
    const reflected=own?.environment||roomModels.get(item.floor+"-shell")?.environment||environment;
    if(reflected)set(item.object,own||room,reflected);
  }
}
function refreshReflections(){
  if(reflectionJob&&reflectionJob.revision!==environmentRevision){
    reflectionJob.cube.dispose();reflectionJob=null;
  }
  if(reflectionJob){
    stepReflection(reflectionJob);
    if(reflectionJob.face===6){finishReflection(reflectionJob);reflectionJob=null;}
    return;
  }
  const current=environmentFor(...state.position);
  const stale=room=>room?.loaded&&(!room.resources||room.floorMounted)&&!room.definition.clay&&room.environmentPreset!==environmentKey(room);
  let next=nextRoomReflection(roomModels.values(),{current,floor:homes?.active||floorOf(state.position[2]),stale,distance:roomDistance});
  if(!next)return;
  const landing=next.definition.indian&&roomModels.get(shellLandings[next.definition.id]);
  if(landing){
    if(landing.environment&&landing.environmentPreset===environmentKey(landing)){
      shareLandingEnvironment(next,landing);return;
    }
    next=landing;
  }
  reflectionJob=startReflection(next.definition);
  if(reflectionJob)stepReflection(reflectionJob);
}
function environmentKey(room){
  return environmentRevision+":"+state.preset+":"+state.fire+":"+Boolean(packs.find(p=>p.name===room.definition.id)?.disabled)+
    ":"+packs.find(p=>p.name===room.definition.id)?.target.width+
    ":"+Math.round((roomShades.get(room.definition.id)||0)*20)+
    (room.definition.id==="terrace"?":"+terraceProbePlace()?.label:"");
}
function terraceProbePlace(){
  return places.filter(p=>p.label.startsWith("Terrace /")).sort((a,b)=>
    Math.hypot(a.position[0]-state.position[0],a.position[1]-state.position[1])-
    Math.hypot(b.position[0]-state.position[0],b.position[1]-state.position[1]))[0];
}
function sceneLightCount(){
  let count=0;scene.traverse(object=>{if(object.isLight)count++;});return count;
}
// The sky with the far city stands in for the neighbourhood until all of it is there, and stays if it can't load.
let firstSky=null;
async function showFirstSky(sky){
  for(const mesh of sky.group.children)await uploadTexture(mesh.material.uniforms.uPic.value);
  await renderer.compileAsync(sky.group,camera,scene);
  if(outsideReveal===1){sky.dispose();return;}
  firstSky=sky;scene.add(sky.group);sky.set(state.preset).catch(error=>console.error("The sky could not change",error));
}
let neighbourBackdrop;
function backdrop(){
  return neighbourBackdrop??=loadNeighbourBackdrop().catch(error=>{neighbourBackdrop=null;throw error;});
}
async function loadNeighbourBackdrop(){
  await backgroundLoadBudget();
  const prepared=await createOutside({THREE,loader,renderer,base:"./assets/outside/2c9788aaa179ff039a1267a3b6d955425e3cd20ced1e573affa203fa1e2f9362/",time:state.preset,first:showFirstSky});
  const maps=new Set();
  prepared.group.traverse(object=>{
    if(!object.isMesh)return;
    for(const material of materialList(object.material))
      for(const uniform of Object.values(material.uniforms||{}))
        if(uniform.value?.isTexture)maps.add(uniform.value);
  });
  for(const map of maps){await backgroundLoadBudget();await uploadTexture(map);}
  for(const reveal of [0,1]){
    prepared.reveal(reveal);
    await backgroundLoadBudget();
    await warmShaders(prepared.group);
  }
  prepared.reveal(0);
  outside=prepared;
  scene.add(outside.group);
  await updateOutside();
}
function fadeOutside(to,duration){
  outsideFade?.resolve();
  return new Promise(resolve=>{
    outsideFade={from:outsideReveal,to,duration,start:performance.now(),resolve};
  });
}
function tickOutside(now){
  outside?.tick(now*.001);
  if(!outsideFade)return;
  const fade=outsideFade,t=THREE.MathUtils.clamp((now-fade.start)/fade.duration,0,1);
  outsideReveal=THREE.MathUtils.lerp(fade.from,fade.to,t*t*(3-2*t));
  outside.reveal(outsideReveal);
  if(t===1){outsideFade=null;fade.resolve();}
}
async function updateOutside(){
  if(!outside)firstSky?.set(state.preset).catch(error=>console.error("The sky could not change",error));
  if(!outside||outsideRequested===state.preset)return;
  const time=state.preset,request=++outsideRequest;
  outsideRequested=time;
  try{
    await outside.prepare(time);
    if(request!==outsideRequest)return;
    if(outside.time!==time){
      await fadeOutside(0,200);
      if(request!==outsideRequest)return;
      await outside.set(time);
      if(request!==outsideRequest)return;
    }
    await fadeOutside(1,state.entered?650:1);
    if(request===outsideRequest){firstSky?.dispose();firstSky=null;}
    if(request===outsideRequest)environmentRevision++;
  }catch(error){
    if(request===outsideRequest){
      outsideFade?.resolve();outsideFade=null;outsideReveal=0;outside.reveal(0);
      environmentRevision++;
    }
    console.error("The outside view could not load: "+time,error);
  }
}
// Everybody's model and motions. The others never go out of the home: outside only the person who is moved is drawn.
// The father comes first and is needed; without one of the others the visit goes on. With "family": false in the
// metadata's layout he is alone and the visit starts as it did before them.
async function loadFamily(from=0,to=Infinity){
  const members=metadata.layout.family===false?PEOPLE.slice(0,1):PEOPLE;
  const files=members.map(({model,motion},i)=>i<from||i>=to?null:Promise.all([loader.loadAsync(releaseAssetURL("./assets/"+model)),
    fetch("./assets/"+motion).then(r=>{if(!r.ok)throw Error("Missing motions: "+motion);return r.json();})]));
  for(const file of files)file?.catch(()=>{});
  if(!from)family=createFamily({state,keys,scene,camera,metadata,indian,doorItems,theater:()=>theater,as,animate:animateAvatar,doorsBlock,notify,
    free:p=>!core?.place(p)&&!blocked(p,metadata.colliders,WALK_RADIUS)&&!doorsBlock(p),open:clearView,surface:solidBelow});
  for(const [i,person] of members.entries()){
    if(!files[i])continue;
    try{
      const [visitor,receipt]=await files[i],before=i?takeOff():null;
      try{
        const detail=metadata.family_detail?.[person.id];
        if(detail){
          if(!["mother","son","daughter"].includes(person.id)||detail!==`./assets/family/detail/${person.id}.json`)
            throw Error("Invalid family detail location: "+person.id);
          visitor.scene.traverse(mesh=>{
            if(!mesh.isMesh)return;
            const binding=visitor.parser.associations.get(mesh);
            if(binding?.meshes==null||binding.primitives==null)
              throw Error("Missing family primitive association: "+mesh.name);
            mesh.userData.familyMesh=visitor.parser.json.meshes[binding.meshes].name;
            mesh.userData.familyPrimitive=binding.primitives;
          });
        }
        const body=dress(person,visitor,receipt);
        family.add({...person},body);
        if(detail)familyDetails.set(person.id,{avatar:body.state.avatar,
          url:releaseAssetURL(detail),status:"entry"});
      }
      finally{if(before)putOn(before);}
    }catch(error){
      if(!i)throw error;
      console.error(person.name+" could not be loaded",error);
    }
  }
}
async function startFamilyDetails(){
  if(!familyDetails.size)return;
  const {upgradeFamilyTextures}=await import("./family-textures.mjs");
  for(const [person,detail] of familyDetails){
    detail.status="preparing";
    try{
      detail.result=await upgradeFamilyTextures({THREE,avatar:detail.avatar,scene,person,url:detail.url,
        async upload(texture){await backgroundLoadBudget();await roomLoadBudget(roomModels.get("F4-Living").definition);await uploadTexture(texture);},
        async warm(root){await backgroundLoadBudget();await roomLoadBudget(roomModels.get("F4-Living").definition);await warmShaders(root);}});
      detail.status="full";
    }catch(error){
      detail.status="failed";detail.error=String(error);
      notify("The "+person+"'s detail textures could not load; the entry textures remain visible.",60000);
      console.error("Family detail upgrade failed: "+person,error);
    }
  }
}
// Makes a loaded person the one who is moved, and returns the body.
function dress(person,visitor,receipt){
  const {height}=person;
  bones=[];legs=[];footwearMeshes=[];indian.hold=null;
  Object.assign(state,{position:[...state.position],sitting:null,seatApproach:null,avatarTransition:null,seatStandPending:false,
    jump:{height:0,velocity:0,active:false},cameraGround:null,size:height/PEOPLE[0].height});
  const initialBounds=new THREE.Box3().setFromObject(visitor.scene,true);
  const factor=height/(initialBounds.max.y-initialBounds.min.y);
  visitor.scene.scale.multiplyScalar(factor);
  visitor.scene.position.y-=initialBounds.min.y*factor;
  for(const clip of Object.values(receipt.clips))clip.speed_mps*=factor;
  state.visitorScale=factor;
  // The hands lie higher on a kurta than on the trousers of the man in the suit.
  let kurta=false;visitor.scene.traverse(obj=>{if(obj.isMesh)kurta||=materialList(obj.material).some(material=>/kurt|kameez/i.test(material.name));});
  basic(visitor.scene);
  state.avatar=new THREE.Group();state.avatar.userData.reflectionVisitor=true;state.avatar.add(visitor.scene);scene.add(state.avatar);
  visitor.scene.traverse(obj=>{
    if(obj.isBone)bones.push({obj,rest:obj.quaternion.clone()});
    if(!obj.isSkinnedMesh)return;
    const joints=new Set(obj.skeleton.bones.flatMap((bone,index)=>
      /^Bip01 [LR] (Foot|Toe0)/.test(bone.name.replaceAll("_"," "))?[index]:[]));
    const {position,skinIndex,skinWeight}=obj.geometry.attributes,vertices=[];
    for(let i=0;i<position.count;i++){
      let weight=0;
      for(let component=0;component<4;component++)if(joints.has(skinIndex.getComponent(i,component)))
        weight+=skinWeight.getComponent(i,component);
      if(weight>=.5)vertices.push(i);
    }
    if(vertices.length)footwearMeshes.push({mesh:obj,vertices});
  });
  recordedMotion=new RecordedMotion(visitor.scene,visitor.animations,receipt);
  seatedGaze=new SeatedGaze(state.avatar,bones,{size:state.size,clip:visitor.animations.find(clip=>clip.name==="seated"),...(kurta?{lap:person.lap}:{})});
  recordedMotion.mixer.update(0);
  scene.updateMatrixWorld(true);
  initializeLegs();
  indian.recliners.embody(state.avatar,bones,state.size===1?undefined:{size:state.size,thigh:legs[0].upper});
  return takeOff();
}
// Whether no wall is between two points of the plan.
function clearView(from,to){
  const origin=v(...from),direction=v(...to).sub(origin),distance=direction.length();
  interactionRay.set(origin,direction.normalize());
  return !interactionWalls.some(wall=>interactionRay.intersectBox(wall,interactionHit)&&interactionHit.distanceTo(origin)<distance-.04);
}
// The street outside, the ground floor, the lobbies, the lift and the stairs.
function createBuilding(){
  const typicalHomes=metadata.typical_homes===true&&Boolean(indian.show);
  core=createCore({scene,camera,renderer,cleanCube,state,metadata,doorItems,solidMeshes,roomModels,indianPack,indianMaterials,notify,doorsBlock,typicalHomes,
    version:"059f11408ecbe657",liftWaits:arriving?"G":"4",homeReady:()=>state.homeOpen,prepareArrival:id=>id==="4"?prepareDuplexLighting(true):undefined,gateSolids:streetSolids,floors:()=>typical?.runtime,
    sun:()=>street?.status.visible?street.sun:null,casters:list=>street?.addCasters(list),
    audio(){ensureAudio();return audio;},culling:()=>roomCulling,solidDistance(from,direction,far){cast.set(from,direction);return solidDistance(.025,far);}});
  street=createStreet({THREE,loader:streetLoader,renderer,scene,camera,state,notify,play:streetSound,version:"0040b565d0a446ee",leaves:"./assets/outside/adbd67e61f4c57f1ab0acfa783e4d79b775864dabb9d41e7c130fe4356aca373/",
    free:p=>core.ready&&!blocked(p,metadata.colliders,WALK_RADIUS)&&!core.blocks(p),people:()=>state.avatar?[state.avatar]:[],outside:()=>outsideTwin||outside,coming:()=>core.ready&&core.status.inCar&&core.status.lift.calls.includes(-12)});
  // The watchman comes when somebody goes down to the ground floor.
  watchman=createWatchman({state,camera,family:()=>family,core:()=>core,doorOpen:()=>core.status.doors?.watch?.progress>.5,as,animate:animateAvatar,
    async dress(person,animations,receipt){
      const {scene:model}=await loader.loadAsync(releaseAssetURL("./assets/"+person.model)),before=takeOff();
      try{return dress(person,{scene:model,animations},{clips:structuredClone(receipt)});}finally{putOn(before);}
    },
    light(avatar,at){const own=core.room(at);if(own?.environment&&lightPerson)lightPerson(avatar,{...own,definition:{...own.definition,id:"watchman"}},own.environment);}});
  addFloors((x,y,z)=>core.height(x,y,z)??street.height(x,y,z),{bounds:(p,r)=>p[2]<-10.5?true:homes?.bounds(p,r),floorAt:p=>homes?.floorAt(p)??null});
  return typicalHomes;
}
let outsideTwin=null,sliding=null,streetSeen=null,streetBoxes={frame:-1,list:[]},streetLoading=null;
// The sound of the street: loaded after the start, as soon as Sound is on. Upstairs only faint, on the balcony, on the terrace and beside an open balcony door.
let streetHeard=null,streetHearing=null;
function hearStreet(){
  if(state.sound&&state.entered)streetHearing??=import("./street-sounds.mjs").then(({createStreetSounds})=>{
    streetHeard=createStreetSounds({sounds:()=>core?.sounds,context(){ensureAudio();return audio;},enabled:()=>state.sound&&state.entered,position:()=>state.position,
      time:()=>state.preset,place:()=>core?.place(),gate:()=>street?.gate,doors:()=>doorItems});
  }).catch(error=>{console.error("The sound of the street could not load; it is tried again in half a minute.",error);setTimeout(()=>{streetHearing=null;},30000);});
  streetHeard?.update();
}
function streetSound(name,options={}){
  if(streetHeard&&!sliding){streetHeard.play(name,options);return;}
  if(name==="gate-start"){sliding??=core.sounds.loop("gate",{at:options.at});sliding.level(.8);return;}
  if(name==="gate-open"||name==="gate-shut"){sliding?.stop();sliding=null;core.sounds.play("gate stop",options);return;}
  core.sounds.play(name==="bell"?"doorbell":name,options);
}
// The four parked vehicles further away are the heaviest thing that is not in the first picture (the scooter beside him comes with the street). They are fetched right after the start and appear only
// when they are complete and the graphics card is ready: at once while he looks elsewhere, otherwise they fade in.
let fetchVehicles,vehiclesHere,vehiclesLook=null,vehiclesFade=null;
const vehiclesWanted=new Promise(resolve=>{fetchVehicles=resolve;}),vehiclesFetched=new Promise(resolve=>{vehiclesHere=resolve;});
const streetLoader={async loadAsync(url){
  if(!arriving||!url.includes("/vehicles.glb"))return loader.loadAsync(url);
  await vehiclesWanted;
  try{
    const file=await retryRoomAsset(()=>loader.loadAsync(url),url);vehiclesHere();
    await readyVehicles(file);return file;
  }finally{vehiclesHere();}
}};
// Their shaders are compiled behind the cover: afterwards that would hold up the picture. Stand-ins with the same shaders as the street
// gives them, and one of each that can fade.
async function warmVehicles(){
  const known={};street.group.traverse(({material})=>{if(material?.isShaderMaterial)known[material.name]=material;});
  const shown={value:0},copy=({name,vertexShader,fragmentShader,uniforms,defines,side,transparent,depthWrite,blending,blendSrc,blendDst},more={})=>{
    return new THREE.ShaderMaterial({name,vertexShader,fragmentShader,uniforms,defines:{...defines},side,transparent,depthWrite,blending,blendSrc,blendDst,...more});};
  const fading=(material,main)=>copy(material,{uniforms:{...material.uniforms,uShown:shown},fragmentShader:"uniform float uShown;"+material.fragmentShader.replace("void main(){","void whole(){")+"\nvoid main(){"+main+"}"});
  const paint=known["street vehicles"]||copy(known["street solid"],{name:"street vehicles",defines:{DUSTY:1},side:THREE.FrontSide}),glass=known["street clear"];
  vehiclesLook={shown,keep:paint,paint:fading(paint,"if(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>=uShown)discard;whole();"),glass:fading(glass,"whole();gl_FragColor*=uShown;")};
  const stand=new THREE.Group(),shape=new THREE.PlaneGeometry(),small=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType}),waiting=[];
  for(const material of [paint,vehiclesLook.paint,vehiclesLook.glass])stand.add(new THREE.Mesh(shape,material));
  for(const target of [null,small]){
    const before=renderer.getRenderTarget();renderer.setRenderTarget(target);
    try{waiting.push(renderer.compileAsync(stand,camera,scene));}finally{renderer.setRenderTarget(before);}
  }
  try{await Promise.all(waiting);}finally{small.dispose();}
}
async function readyVehicles(file){
  const points=[],spot=new THREE.Vector3(),fade=vehiclesLook;
  file.scene.updateMatrixWorld(true);
  file.scene.traverse(({isMesh,geometry,matrixWorld})=>{
    if(!isMesh)return;
    const {position}=geometry.attributes,step=Math.max(1,Math.floor(position.count/500));
    for(let i=0;i<position.count;i+=step)points.push(new THREE.Vector3().fromBufferAttribute(position,i).applyMatrix4(matrixWorld));
  });
  const seen=()=>street.group.visible&&points.some(point=>{spot.copy(point).project(camera);return spot.z<1&&Math.abs(spot.x)<1.04&&Math.abs(spot.y)<1.04;});
  for(const since=performance.now();seen()&&performance.now()-since<1000;)await nextFrame();
  fade.on=seen();vehiclesFade=fade;
}
// Runs before the first picture with them: "extras" ends right after the street has put them in their places.
async function showVehicles(there){
  const fade=vehiclesFade;vehiclesFade=null;if(!there||!fade)return;
  if(fade.on){
    const worn=[];street.group.traverse(object=>{if(/^vehicles/.test(object.name)){worn.push([object,object.material]);object.material=object.name.endsWith("clear")?fade.glass:fade.paint;}});
    for(const since=performance.now();fade.shown.value<1;){await nextFrame();fade.shown.value=Math.min(1,(performance.now()-since)/700);}
    for(const [object,material] of worn)object.material=material;
  }
  fade.paint.dispose();fade.glass.dispose();      // "keep" stays: its shaders are for vehicles he has not seen yet
}
function loadStreet(){
  return streetLoading??=street.load().then(warmStreet).then(()=>{metadata.colliders=metadata.colliders.concat(street.colliders);showStreet();return street;})
    .catch(error=>{streetLoading=null;throw error;});
}
// The street's shaders, for the picture and for reflections, before it is seen. It also gives the neighbourhood new ones, and at home
// that is in the windows already: a stand-in with the same shaders gets them first, so that the real one finds them finished.
async function warmStreet(){
  const roots=[street.group],small=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType}),waiting=[];
  if(!arriving&&outside){
    const twin=new THREE.Group(),known=new Set();
    outside.group.traverse(({isMesh,name,geometry,material:m})=>{
      if(!isMesh||!m.isShaderMaterial||known.has(m))return;
      known.add(m);const {vertexShader,fragmentShader,side,transparent,depthWrite,alphaToCoverage}=m;
      const part=new THREE.Mesh(geometry,new THREE.ShaderMaterial({name:m.name,vertexShader,fragmentShader,uniforms:{...m.uniforms},side,transparent,depthWrite,alphaToCoverage}));
      part.name=/^outside (far|sky)$/.test(name)?name:"";twin.add(part);      // the street changes these two by name; it must not take a stand-in for one of its houses
    });
    outsideTwin={group:twin,setDayLift(){}};street.update(0);roots.push(twin);      // at once: the next picture already asks for them
    await street.extras;
    // Its pictures, one at a time: all of them together would come with its first picture.
    const pictures=new Set();
    street.group.traverse(({material})=>{for(const {value} of Object.values(material?.uniforms||{}))if(value?.isTexture&&!value.isRenderTargetTexture&&!value.isDepthTexture&&!value.isCubeTexture)pictures.add(value);});
    for(const picture of pictures)await uploadTexture(picture);
  }
  for(const target of [null,small]){
    const before=renderer.getRenderTarget();renderer.setRenderTarget(target);
    try{for(const root of roots)waiting.push(renderer.compileAsync(root,camera,scene));}finally{renderer.setRenderTarget(before);}
  }
  try{await Promise.all(waiting);}finally{small.dispose();outsideTwin=null;}
}
// The street is drawn only from the ground floor, by the same height as in core.mjs (down): above it the home is no longer hidden, and the
// street's reflections would take in all of it. From the home the neighbourhood shows its own street, as before.
function showStreet(){
  const down=state.position[2]<-10.5,low=Boolean(street?.ready)&&down,seen=down+"/"+low+"/"+(outside?outside.group.id:"")+"/"+(homes?.active||"");
  if(seen===streetSeen)return;
  streetSeen=seen;street?.shown(low);outside?.setNearStreetVisible?.(!low);outside?.setOwnPlotVisible?.(!low);outside?.setDayLift?.(low?0:1);
  // Until the street is there, he sees the plot of the view from the windows: just under the floor of the parking, not in it.
  outside?.group.traverse(o=>{if(/own.plot$/.test(o.name)){o.position.y=(o.userData.height??=o.position.y)-(down?.05:0);o.updateMatrix();}});
  if(homes?.active)street.home(Number(homes.active.slice(1)),false);
  if(low&&outside){const west=[];outside.group.traverse(o=>{if(/^outside west/.test(o.name.replaceAll("_"," "))&&o.visible)west.push(o);});street.addCasters(west);}
}
// What the camera must not pass on the street and at the gate, as boxes in plan metres.
function streetSolids(){
  if(!street?.status.visible)return [];
  if(streetBoxes.frame!==state.frameCount){
    // The open small gate stands across the way in: its turned leaf as a row of small boxes.
    const list=street.solids(),{small,south}=street.status;
    if(small>.02&&south===0)for(let t=.08;t<LEAF.long;t+=.12){const x=HINGE[0]+t*Math.sin(small*OPEN),y=HINGE[1]-t*Math.cos(small*OPEN);list.push([x-.07,y-.07,-12.2,x+.07,y+.07,-9.75]);}
    streetBoxes={frame:state.frameCount,list};
  }
  return streetBoxes.list;
}
// The home gets ready while he is still outside, a little in every frame: shaders with and without reflections, pictures, shapes and the
// search trees. Otherwise all of it would come at once, when he opens his front door.
const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
async function warmHome(){
  const parts=scene.children.flatMap(object=>object===street.group||/^(Shared core|outside)/.test(object.name)?[]:object.children.length>1&&!object.isMesh?[...object.children]:[object]);
  const known=new Set(),small=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType}),reflected=core.room([6.6,4.4,-12])?.environment,stage=new THREE.Scene(),waiting=new Set(),drawing=[];
  for(const part of parts){
    const fresh=new Map(),meshes=[];
    part.traverse(object=>{if(!object.isMesh)return;meshes.push(object);for(const material of materialList(object.material))if(!known.has(material)){known.add(material);fresh.set(material,material.envMap);}});
    if(!meshes.length)continue;
    if(fresh.size)for(const environment of reflected?[null,reflected]:[null])for(const target of [null,small]){
      const before=renderer.getRenderTarget();
      try{
        for(const material of fresh.keys()){if(environment)material.envMap=environment;material.needsUpdate=true;}
        renderer.setRenderTarget(target);const job=renderer.compileAsync(part,camera,scene).finally(()=>waiting.delete(job));waiting.add(job);
      }finally{for(const [material,own] of fresh){material.envMap=own;material.needsUpdate=true;}renderer.setRenderTarget(before);}
      await nextFrame();
      // Never a long queue at the graphics card: whatever the picture itself needs would have to wait behind it.
      while(waiting.size>3)await Promise.race(waiting);
    }
    for(const material of fresh.keys())for(const key of ["map","normalMap","roughnessMap","metalnessMap","aoMap","emissiveMap","alphaMap","bumpMap"])if(material[key])await uploadTexture(material[key]);
    drawing.push([part,meshes]);
  }
  await Promise.all(waiting);
  for(const [part,meshes] of drawing){
    // Drawn once, far too small to matter, so that its shapes are on the graphics card.
    const drawn=meshes.filter(object=>!object.isReflector&&!object.isSkinnedMesh),state_=drawn.map(object=>[object,object.frustumCulled,object.visible]),shown=part.visible,before=renderer.getRenderTarget();
    part.visible=true;for(const object of meshes)object.frustumCulled=false;for(const object of meshes)if(object.isReflector)object.userData.wasShown=object.visible,object.visible=false;
    stage.children=[part];
    try{renderer.setRenderTarget(small);renderer.render(stage,camera);}
    finally{stage.children=[];renderer.setRenderTarget(before);part.visible=shown;for(const [object,culled] of state_)object.frustumCulled=culled;for(const object of meshes)if(object.isReflector){object.visible=object.userData.wasShown;object.frustumCulled=true;}}
    await nextFrame();
  }
  small.dispose();
  for(let left=solidMeshes.length;left>0;left--){if(!solidMeshes.some(({geometry})=>geometry&&!geometry.boundsTree&&(geometry.index??geometry.attributes.position).count>=300))break;indexSolids(1);await nextFrame();}
}
// He looks different to the graphics card in the parking (other reflections) and in the lift's mirror: both ready before he gets there.
async function warmVisitor(){
  const own=new Map(),small=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType}),waiting=[];
  state.avatar.traverse(object=>{if(object.isMesh)for(const material of materialList(object.material))own.set(material,material.envMap);});
  for(const [place,target] of [[STREET_START.position,null],[[6.6,4.4,-12],null],[[13.3,5.9,-12],small]]){
    const environment=(core.room(place)||street.room(place))?.environment,before=renderer.getRenderTarget();if(!environment)continue;
    try{for(const material of own.keys()){material.envMap=environment;material.needsUpdate=true;}renderer.setRenderTarget(target);waiting.push(renderer.compileAsync(state.avatar,camera,scene));}
    finally{for(const [material,environment] of own){material.envMap=environment;material.needsUpdate=true;}renderer.setRenderTarget(before);}
  }
  try{await Promise.all(waiting);}finally{small.dispose();}
}
// The theater gives his clothes new shaders, for the light of the film. He keeps the old ones until the new ones are compiled.
const lookOf=({onBeforeCompile,customProgramCacheKey})=>({onBeforeCompile,customProgramCacheKey}),visitorTwins=[];
function visitorLooks(){
  const looks=new Map();
  state.avatar.traverse(object=>{if(object.isMesh)for(const material of materialList(object.material))looks.set(material,lookOf(material));});
  return looks;
}
async function changeLooks(before){
  const after=new Map([...before.keys()].map(material=>[material,lookOf(material)])),twins=new Map(),worn=[];
  for(const [material,look] of after)twins.set(material,Object.assign(material.clone(),look));
  visitorTwins.push(...twins.values());      // kept: they hold the shaders for places he has not been to yet
  for(const [material,look] of before){Object.assign(material,look);material.needsUpdate=true;}
  state.avatar.traverse(object=>{if(!object.isMesh)return;worn.push([object,object.material]);object.material=Array.isArray(object.material)?object.material.map(material=>twins.get(material)):twins.get(object.material);});
  let ready;try{ready=warmVisitor();}finally{for(const [object,material] of worn)object.material=material;}
  await ready;
  for(const [material,look] of after){Object.assign(material,look);material.needsUpdate=true;}
}
const onStreet=()=>state.position[2]<-10&&state.position[0]<.35&&Boolean(street?.status.visible);
async function arrive(){
  let done=0;const step=job=>job.then(value=>{progress(20+25*++done,"Opening the street...");return value;});
  progress(12,"Opening the street...");
  setupPlaces();createBuilding();
  Object.assign(state,{position:[...STREET_START.position],yaw:STREET_START.yaw,avatarYaw:STREET_START.yaw,pitch:STREET_START.pitch});
  await Promise.all([step(core.load()),step(loadStreet()),step(loadFamily(0,1))]);
  Object.assign(state,{position:[...STREET_START.position],yaw:STREET_START.yaw,avatarYaw:STREET_START.yaw,pitch:STREET_START.pitch});
  blendLights();showStreet();street.update(0);core.update(0);updateCamera();applyEnvironment();
  // Sky and neighbours belong to the first picture, and unpacking them would hold it up later. Nobody waits longer than three seconds for them.
  const around=backdrop().catch(error=>console.error("The outside view could not load; keeping the sky.",error));
  await Promise.all([renderer.compileAsync(scene,camera),warmVisitor(),warmVehicles()]);
  await Promise.race([around,new Promise(resolve=>setTimeout(resolve,3000))]);
  showStreet();
  // The street fits their shaders to its own light and takes its two reflections again, one each time.
  for(let turn=0;turn<2;turn++){street.update(0);await nextFrame();}
  await renderer.compileAsync(scene,camera);
  renderer.render(scene,camera);
  const entered=new Promise(resolve=>$("enter").addEventListener("click",resolve,{once:true}));
  state.ready=true;state.loadMs=performance.now()-startedAt;
  state.entryBytes=performance.getEntriesByType("resource").reduce((s,r)=>s+r.encodedBodySize,0);
  progress(100,"The street is ready.");$("enter").disabled=false;
  // The vehicles behind him, while he reads the cover. The home comes after the click and after them: on a slow connection they would share it.
  fetchVehicles();street.extras.then(showVehicles).catch(error=>console.error("The parked vehicles could not appear softly.",error));
  await entered;
  await Promise.race([vehiclesFetched,new Promise(resolve=>setTimeout(resolve,2500))]);
}
async function load(){
  try{
    metadata=await fetch(releaseAssetURL("./assets/metadata.json")).then(r=>{if(!r.ok)throw Error("Missing scene metadata");return r.json();});
    nativeEntry=metadata.pack_manifest.length>0&&metadata.pack_manifest.every(pack=>pack.indian&&!pack.clay);
    if(nativeEntry){
      const weight=metadata.interior_day_weight??12;
      if(!Number.isFinite(weight)||weight<6||weight>12)throw Error("Interior daylight weight must be between 6 and 12");
      for(const definition of metadata.pack_manifest)if(definition.id!=="terrace")definition.interior_day_weight=weight;
    }
    if(metadata.people_probes){
      const response=await fetch(releaseAssetURL(metadata.people_probes));
      if(!response.ok)throw Error("People-light field could not load: HTTP "+response.status);
      peopleField=createPeopleField(await response.json());
    }
    for(const definition of metadata.pack_manifest){
      const model=new THREE.Group();model.name=definition.id;model.visible=false;
      scene.add(model);roomModels.set(definition.id,{definition,model,loaded:false,modelReady:false,presented:false});
    }
    const nativeFloor=metadata.pack_manifest.filter(pack=>pack.floor==="F4");
    // A floor's new doors, seats and lamps come in once all its rooms have the new furniture.
    const furnished=["F4","F5"].filter(floor=>metadata.pack_manifest.every(pack=>pack.floor!==floor||pack.indian));
    const indianParts=await loadIndianParts(releaseAssetURL("./assets/indian-parts.json"),metadata,furnished);
    indian=createIndianInteractions({parts:indianParts,
      scene,state,doorItems,packs,roomModels,motion:()=>recordedMotion,theater:()=>theater,notify,audio(){ensureAudio();return audio;}});
    addNativeFurnitureBounds();
    if(arriving)try{await arrive();}catch(error){
      if(state.entered)throw error;
      console.error("The street could not load; the visit starts at home.",error);progress(0,"The street could not load. Opening the home instead...");
      const home=new URL(location.href);home.searchParams.set("start","home");location.replace(home);return;
    }
    progress(8,"Opening the lower level...");
    await loadSurfaces();
    for(const definition of metadata.pack_manifest.filter(p=>!nativeEntry||entryRooms.has(p.id)))await loadModel(definition);
    await loadIndianFurniture();
    wallArtChecks=nativeEntry?[]:await loadWallArt({loader,metadata,roomModels,basic,probes:bakedAccessoryProbes});
    const lit=metadata.pack_manifest.filter(p=>!p.clay);
    // The first view is Living. Other rooms retain their furnished previews
    // until their full atlases stream after entry.
    const heroIds=new Set(["F4-Living"]);
    const heroes=lit.filter(p=>heroIds.has(p.id));
    // Baked contact shadows must not be exposed before their owning furniture exists.
    for(const definition of lit.filter(p=>p.floor==="F4"&&(!nativeEntry||entryRooms.has(p.id))||heroIds.has(p.id)))await loadIndianRoom(definition);
    for(const definition of lit.filter(p=>!nativeEntry||entryRooms.has(p.id)))await performLoadPack(definition,true);
    for(const definition of heroes)await performLoadPack(definition,true,true);
    progress(55,"Opening the textured living space...");
    if(!arriving){updateCamera();renderer.render(scene,camera);}
    progress(72,"Preparing your visitor...");
    const interactions=await loader.loadAsync("./assets/interactions.glb");
    basic(interactions.scene);scene.add(interactions.scene);
    await indian.load(indianPack.loader,basic,"./indian-pack/rooms/");
    for(const item of metadata.interactives){
      const native=indian.object(item);
      const legacy=interactions.scene.getObjectByName(item.id.replaceAll(" ","_")) ||
        interactions.scene.getObjectByName(item.id);
      if(native&&legacy)legacy.removeFromParent();
      const object=native||legacy;
      if(!object)throw Error(`Missing operable object: ${item.id}`);
      if(item.id==="BBQ lid"&&!item.pack){
        item.pivot=[item.rect[0],item.rect[1],
          /^[HJ]/.test(metadata.layout.revision)?item.z1:item.z0];item.angle=Math.PI/2;
        moveHingePivot(object,v(...item.pivot));
      }
      if(item.glazed){
        const materials=Array.isArray(object.material)?object.material:[object.material];
        for(const material of materials){material.transparent=true;material.opacity=.18;material.depthWrite=false;}
      }
      object.updateWorldMatrix(true,true);
      const r=item.rect,height=item.z0!=null?(item.z0+item.z1)/2:
        new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()).y;
      const aimLocal=object.worldToLocal(v((r[0]+r[2])/2,(r[1]+r[3])/2,height));
      doorItems.push({...item,object,aimLocal,rest:object.quaternion.clone(),origin:object.position.clone(),progress:0,target:0});
      if(item.solid!==false)object.traverse(part=>{if(part.isMesh)solidMeshes.push(part);});
    }
    pairLeaves();
    controls.push(...(metadata.controls||[]).filter(c=>c.kind==="light"&&!roomModels.get(c.room)?.definition.clay).map(c=>({...c,on:true})));
    setupLightMenu();
    const waterControls=(metadata.controls||[]).filter(c=>c.kind==="water");
    if(waterControls.length){
      const water=await loader.loadAsync("./assets/water.glb");scene.add(water.scene);
      for(const definition of waterControls){
        const object=water.scene.getObjectByName(definition.object.replaceAll(" ","_"))||water.scene.getObjectByName(definition.object);
        if(!object)throw Error("Missing water fixture: "+definition.id);
        object.visible=false;
        object.traverse(o=>{
          if(o.isMesh)o.material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
            uniforms:{clock:{value:0},droplets:{value:definition.id.includes("shower")?1:0},phase:{value:o.id*.37}},
            vertexShader:"varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
            fragmentShader:`varying vec2 p;uniform float clock,droplets,phase;void main(){
              float band=fract(p.y*60.-clock*30.+phase);
              float rain=smoothstep(.2,.35,band)*(1.-smoothstep(.7,.8,band));
              float alpha=mix(.25+.1*sin(p.y*80.+clock*12.),rain*.5,droplets);
              gl_FragColor=vec4(.68,.85,.93,alpha);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }`});
        });
        controls.push({...definition,object,aim:new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()),
          on:false,label:definition.id.includes("shower")?"the shower":"the tap"});
      }
    }
    progress(82,"Preparing your visitor...");
    await loadFamily(arriving?1:0);
    const firepit=metadata.layout.amenities.firepit,flameBase=3+firepit.height_m-.03;
    if(!Number.isFinite(flameBase)||!Number.isFinite(firepit.flame_height_m)||firepit.flame_height_m<=0)
      throw Error("Firepit needs a finite rim and positive flame height");
    state.flames=createFlames([firepit.center[0],flameBase,-firepit.center[1]],firepit.flame_height_m);scene.add(state.flames);
    if(!arriving)setupPlaces();
    if(!arriving&&metadata.layout.room_labels){
      const entry=places.find(place=>place.label==="F4 / Living");
      if(entry){
        state.position=[...entry.position];state.yaw=entry.yaw;state.avatarYaw=entry.yaw;state.pitch=entry.pitch;
      }
    }
    if(metadata.layout.family===false){if(!arriving)family.alone();}else family.start({away:arriving});updateDoors(0);
    progress(95,"Finishing the lighting...");
    // The view belongs to the first picture. It starts once the home's own files are here, and nobody waits longer than three seconds for it.
    const around=arriving?null:backdrop().catch(error=>console.error("The outside view could not load; keeping the sky.",error));
    blendLights();
    if(!arriving){updateCamera();for(const definition of heroes)bakeReflection(definition);}
    applyEnvironment();
    const looks=arriving?visitorLooks():null;
    theater=createTheater({layout:indian.recliners.status.length?LAYOUTS.recliners:indian.covers("F5")?LAYOUTS.indian:LAYOUTS.enlarged,scene,camera,renderer,state,keys,metadata,packs,roomModels,solidMeshes,bones,
      furnish:indianMaterials.setWeights,doors:doorItems,surfaces:surfaceMaps,notify,audio(){ensureAudio();return audio;},
      clear:(x,y,z)=>!blocked([x,y,z],metadata.colliders,WALK_RADIUS)&&!doorsBlock([x,y,z]),others:()=>family.others()});
    const hand=list=>list.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 R Finger1").obj.position.length();
    for(const {body} of family.people.slice(1))theater.join(body.state.avatar,body.bones,hand(body.bones)/hand(bones));
    theater.update(0);applyEnvironment();
    if(looks)await changeLooks(looks);
    if(arriving){
      // He is outside: get everything ready without holding up the picture.
      await warmHome();
      const culler=await import("./stage3/room-culling.mjs");await culler.measureScene?.({scene,metadata,doors:doorItems}).catch(error=>console.warn("The home is measured in one go:",error));
      roomCulling=culler.createRoomCulling({scene,camera,metadata,doors:doorItems});await installTypicalServices();core.homeArrived();openHome();environmentRevision++;
    }else{
    await warmShaders(scene);
    indexSolids();
    await Promise.race([around,new Promise(resolve=>setTimeout(resolve,3000))]);
    renderer.render(scene,camera);
    const entered=new Promise(resolve=>$("enter").addEventListener("click",resolve,{once:true}));
    state.ready=true;state.loadMs=performance.now()-startedAt;
    state.entryBytes=performance.getEntriesByType("resource").reduce((s,r)=>s+r.encodedBodySize,0);
    roomCulling=(await import("./stage3/room-culling.mjs")).createRoomCulling({scene,camera,metadata,doors:doorItems});
    createBuilding();
    await installTypicalServices();
    openHome();
    progress(100,"Your duplex is ready.");$("enter").disabled=false;
    entryOutsidePending=true;
    await entered;
    }
    const later=new Set(lit);
    await around;entryOutsidePending=false;
    for(const id of ["F4-Living","F4-Dining","F4-Kitchen","F4-shell"]){
      const definition=lit.find(pack=>pack.id===id);
      if(!definition)continue;
      later.delete(definition);
      try{await loadPack(definition);}
      catch(error){
        console.error("Entry room load failed: "+definition.id,error);
        notify("Could not load "+placeLabel(metadata.layout,definition.room)+". Use Go to to retry. "+error.message,15000);
      }
    }
    while(later.size){
      const from=state.position[2]<-1.5?[12,4.35,0]:state.position,definition=[...later].sort((a,b)=>roomDistance(a,from)-roomDistance(b,from))[0];
      later.delete(definition);
      try{await loadPack(definition);}
      catch(error){
        console.error("Room load failed: "+definition.id,error);
        notify("Could not load "+placeLabel(metadata.layout,definition.room)+". Use Go to to retry. "+error.message,15000);
      }
    }
    startFamilyDetails().catch(error=>{
      for(const detail of familyDetails.values()){detail.status="failed";detail.error=String(error);}
      notify("Family detail textures are unavailable; the entry textures remain visible.",60000);
      console.error("Family detail module could not start",error);
    });
    core.load().then(loadStreet).catch(error=>console.error("The lobby or the street could not load yet; it is tried again at the front door and with Go to.",error))
      .finally(()=>{state.homeLoaded=true;});
  }catch(error){
    progress(0,"The viewer could not load: "+error.message);
    notify("Local viewer load failed: "+error.message,60000);
    console.error(error);
  }
}
function doorsBlock(p){
  if(core?.blocks(p)||p[2]<-10&&street?.blocks(p,WALK_RADIUS))return true;
  const swing=doorItems.find(d=>d.kind==="swing");
  if(p[2]>=2&&!state.sitting?.swingAnchor&&swing&&(swing.target>.01||swing.progress>.01)&&
    circleRect(p[0],p[1],swing.sweep||metadata.layout.amenities.swing.sweep_rect,WALK_RADIUS))return true;
  return doorItems.some(d=>interactionCollision(p,d,d.progress,WALK_RADIUS));
}
function roomAt(p){
  return core?.place(p)||street?.place(p)||placeName(metadata?.layout,p);
}
function firstPersonPitch(){
  if(/bath|WC/i.test(roomAt(state.position)))return .45;
  if(/Closet/i.test(roomAt(state.position)))return .12;
  if(/Kitchen/i.test(roomAt(state.position)))return .16;
  if(state.position[2]>2&&Math.hypot(state.position[0]-2.8,state.position[1]-4.6)<.7)return .40;
  if(state.position[2]>2&&Math.hypot(state.position[0]-8.65,state.position[1]-1.25)<.7)return .45;
  return 0;
}
const places=[];
function addNativeFurnitureBounds(){
  // The terrace door's fixed pane, beside its sliding leaf.
  if(!metadata.colliders.some(c=>c.name==="Terrace door pane"))metadata.colliders.push({name:"Terrace door pane",rect:[8.15,5.95,9.315,5.98],z0:3,z1:5.25});
  for(const level of metadata.layout.levels)for(const [index,item] of level.furniture.entries()){
    if(item.type==="shower"){
      const r=item.rect;
      metadata.colliders=metadata.colliders.filter(c=>c.name!==level.id+" shower"+index);
      metadata.colliders.push({name:"Shower glass",rect:[r[2]-.005,r[1],r[2]+.005,r[3]],
        z0:level.elevation+.06,z1:level.elevation+2.025});
    }
    if(item.type==="dining_table"){
      if(metadata.layout.dining_chairs)continue;
      if(metadata.interactives.some(i=>i.subtype==="chair"))continue;
      const r=item.rect;
      const positions=[];
      for(const x of [r[0]+.4,r[2]-.4])positions.push([x,r[1]-.5,0],[x,r[3]+.5,Math.PI]);
      positions.push([r[0]-.5,(r[1]+r[3])/2,Math.PI/2],[r[2]+.5,(r[1]+r[3])/2,-Math.PI/2]);
      for(const [x,y,yaw] of positions){
        metadata.colliders.push({name:"Dining chair",rect:[x-.245,y-.245,x+.245,y+.245],z0:level.elevation,z1:level.elevation+.87});
        nativeSeats.push({name:"dining chair",rect:[x-.245,y-.245,x+.245,y+.245],position:[x,y,level.elevation],height:.515,yaw});
      }
    }
    if(item.type==="wc"){
      const dir={N:[0,-1],S:[0,1],E:[-1,0],W:[1,0]}[item.back];
      const center=[item.at[0]+dir[0]*.26,item.at[1]+dir[1]*.26];
      const points=[-.26,.32].flatMap(a=>[-.185,.185].map(b=>[center[0]+dir[0]*a-dir[1]*b,center[1]+dir[1]*a+dir[0]*b]));
      metadata.colliders.push({name:"Toilet",rect:[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),
        Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))],z0:level.elevation+.325,z1:level.elevation+1.165});
    }
  }
}
function setupPlaces(){
  interactionWalls.length=0;
  cameraBounds.length=0;
  if(metadata.pack_manifest.some(pack=>pack.id==="F4-Kitchen"&&pack.indian)){
    // The native hood is hollow. Camera-only bottom/side margins keep the shoulder view in front, not under or beside it.
    cameraBounds.push(new THREE.Box3(v(12.9285-.3,3.4300,1.9004-.2),v(13.7715+.3,2.9285,2.6590)));
  }
  // Native picture-light strips are thin and their brass shades project back
  // towards the wall. Lower camera-only envelopes stop the view in front of them.
  const pictureLights=[
    ["F4-Living",12.373,1.9395,-5.716,12.387,1.943,-5.384],
    ["F4-Bed-2",1.394,2.0855,-10.307,1.726,2.089,-10.293],
    ["F4-Bed-3",12.793,2.0855,-9.366,12.807,2.089,-9.034],
    ["F4-Master-bath",3.834,2.0825,-6.457,4.166,2.086,-6.443],
    ["F4-Master-bed",2.234,1.9715,-.3571,2.5661,1.975,-.343],
    ["F4-Open-lounge",7.394,1.9655,-8.1571,7.726,1.969,-8.143],
    ["F4-Open-lounge",6.674,1.9655,-8.1571,7.0061,1.969,-8.143],
    ["F4-shell",9.234,3.4554,-10.3071,9.5661,3.459,-10.293],
    ["F5-Upper-bedroom",12.793,4.9724,-9.2661,12.807,4.976,-8.934],
  ];
  for(const [id,x0,y0,z0,x1,y1,z1] of pictureLights){
    if(!metadata.pack_manifest.some(pack=>pack.id===id&&pack.indian))continue;
    cameraBounds.push(new THREE.Box3(new THREE.Vector3(x0-.18,y0-.30,z0-.18),
      new THREE.Vector3(x1+.18,y1+.07,z1+.18)));
  }
  for(const wall of metadata.colliders.filter(c=>/^F[1-5] wall\d/.test(c.name))){
    interactionWalls.push(new THREE.Box3(v(wall.rect[0],wall.rect[3],wall.z0),v(wall.rect[2],wall.rect[1],wall.z1)));
  }
  for(const level of metadata.layout.levels){
    const balconies=level.id==="F4"?(metadata.layout.terrace?.covered_outdoor_pockets||[])
      .filter(pocket=>["West balcony","Utility"].includes(pocket.name)&&!level.rooms.some(room=>room.name===pocket.name))
      .map(pocket=>({...pocket,use:"balcony",menuLabel:pocket.name==="Utility"?"Utility balcony":"Master balcony"})):[];
    for(const room of [...level.rooms,...balconies]){
      if(["Lift","Core lobby","Building stair","Hall"].includes(room.name))continue;
      const r=room.rect,swapped=level.id==="F4"&&metadata.layout.room_labels;
      const bathroom=room.use==="bath";
      const preferred=(bathroom?({ "Master bath":[4.1,5.25],"Bath 2":[6.95,9.35],
        "Common WC":[11.4,8.6],Bathroom:[11.4,8.2]})[room.name]:null)||
        (swapped&&({Living:[10.25,6.1],Dining:[7.8,3.0]})[room.name]);
      const center=preferred?[...preferred,level.elevation]:[room.name==="Dining"?7.75:room.name==="Kitchen"?13.1:
        room.name==="Closet"?r[2]-.4:(r[0]+r[2])/2,
        room.name==="Dining"?2.7:room.name==="Kitchen"?1.3:
        room.name==="Closet"?r[3]-.4:(r[1]+r[3])/2,level.elevation],candidates=[];
      for(let x=r[0]+.35;x<r[2]-.3;x+=.25)for(let y=r[1]+.35;y<r[3]-.3;y+=.25){
        const p=[x,y,level.elevation];if(!room.cutouts?.some(q=>q[0]<x&&x<q[2]&&q[1]<y&&y<q[3])&&
          !blocked(p,metadata.colliders,WALK_RADIUS)&&!doorsBlock(p))candidates.push(p);
      }
      candidates.sort((a,b)=>Math.hypot(a[0]-center[0],a[1]-center[1])-Math.hypot(b[0]-center[0],b[1]-center[1]));
      if(candidates.length){
        const position=candidates[0];
        const fixtures=level.furniture.filter(f=>(f.rect||f.at)&&["basin","wc","shower","bed","sofa","kitchen","wardrobe","dining_table","tv"].includes(f.type))
          .filter(f=>{const [x,y]=f.rect?[(f.rect[0]+f.rect[2])/2,(f.rect[1]+f.rect[3])/2]:f.at;return x>=r[0]-.01&&x<=r[2]+.01&&y>=r[1]-.01&&y<=r[3]+.01;});
        const fixture=(room.name==="Home theater"?fixtures.find(f=>f.type==="tv"):null)||fixtures.find(f=>f.type==="basin")||fixtures[0];
        const target=fixture?(fixture.rect?[(fixture.rect[0]+fixture.rect[2])/2,(fixture.rect[1]+fixture.rect[3])/2]:[...fixture.at]):
          room.name==="Open lounge"?[8.2,5]:[(r[0]+r[2])/2,r[3]];
        if(bathroom){target[0]=(r[0]+r[2])/2;target[1]=r[3]-.35;}
        if(room.name==="Kitchen"){target[0]=13.35;target[1]=2.95;}
        if(room.name==="Home theater"){target[0]=13.70;target[1]=.62;}
        if(room.name==="Closet"){target[0]=position[0];target[1]=r[1]+.15;}
        if(fixture?.type==="wc"){
          const direction={N:[0,-1],S:[0,1],E:[-1,0],W:[1,0]}[fixture.back];
          target[0]+=direction[0]*.31;target[1]+=direction[1]*.31;
        }
        const height=room.name==="Closet"?1.4:
          ({basin:1.35,wc:.65,shower:1.4,bed:.8,sofa:.85,kitchen:1.1,wardrobe:1.25,dining_table:1.0,tv:1.5}[fixture?.type]??1.4);
        places.push({label:level.id+" / "+(room.menuLabel||placeLabel(metadata.layout,room.name)),roomKey:room.name,position,
          yaw:room.name==="West balcony"?-Math.PI/2:Math.atan2(target[0]-position[0],target[1]-position[1]),
          pitch:bathroom?.18:THREE.MathUtils.clamp(Math.atan2(EYE_HEIGHT-height,1.4+Math.hypot(target[0]-position[0],target[1]-position[1])),.08,.4)});
      }
    }
  }
  places.push(...STREET_PLACES,...CORE_PLACES);
  places.push({label:"Terrace / swing",position:[2.8,4.6,3],yaw:Math.PI,pitch:.04},
    {label:"Terrace / gazebo",position:[4.8,6.45,3],yaw:-.25,pitch:.08},
    {label:"Terrace / BBQ",position:[8.65,1.25,3],yaw:Math.atan2(-.05,-.78),pitch:.08});
  places.forEach((p,i)=>{const option=document.createElement("option");option.value=String(i);option.textContent=p.label;$("go-to").append(option);});
  for(const level of metadata.layout.levels)for(const op of level.openings){
    if(op.type!=="window")continue;
    const r=op.at,z=level.elevation;
    cameraBounds.push(new THREE.Box3().setFromPoints([v(r[0],r[1],z+(op.sill??.9)),v(r[2],r[3],z+(op.head??2.2))]));
  }
}
function setMenu(value){
  state.menu=value;$("menu").hidden=!value;keys.clear();drag.clear();state.touchWalk=[0,0];
  if(value){document.exitPointerLock?.();$("close-menu").focus();}
  else document.activeElement.blur?.();
}
function interactionAim(item){
  return item.object.localToWorld(item.aimLocal.clone());
}
function closest(){
  const way=street?.candidate();if(way)return {...way,type:"core"};
  const outside=core?.candidate();
  return outside===undefined?closestAtHome():outside;
}
function closestAtHome(){
  const items=doorItems.filter(indian.offered).map(item=>{
    const aim=indian.aim(item,camera)||interactionAim(item);
    let distance=Math.hypot(state.position[0]-aim.x,state.position[1]+aim.z,
      state.position[2]-floorZ(item.floor));
    if(item.kind==="hinge")distance=Math.min(distance,Math.hypot(
      state.position[0]-(item.rect[0]+item.rect[2])/2,
      state.position[1]-(item.rect[1]+item.rect[3])/2,
      state.position[2]-floorZ(item.floor)));
    return {type:"door",item,aim,distance};
  });
  if(mayLeave())items.push(...family.near());
  const pit=metadata.layout.amenities.firepit.center;
  items.push({type:"fire",distance:Math.hypot(state.position[0]-pit[0],state.position[1]-pit[1],state.position[2]-3)});
  for(const control of controls)items.push({type:control.kind,item:control,
    distance:Math.hypot(...state.position.map((p,i)=>p-control.position[i]))});
  const score=entry=>{
    const p=entry.item?.position||(entry.item?.rect?
      [(entry.item.rect[0]+entry.item.rect[2])/2,(entry.item.rect[1]+entry.item.rect[3])/2]:pit);
    const height=entry.item?.z0!=null?(entry.item.z0+entry.item.z1)/2:
      entry.type==="door"?entry.item.position[2]:
      (entry.item?.position?.[2]??3)+(entry.type==="fire"?.45:1.05);
    const aim=entry.aim||entry.item?.aim||v(p[0],p[1],height);
    const origin=v(state.position[0],state.position[1],state.position[2]+1.45);
    const direction=aim.clone().sub(origin),distance=direction.length();
    interactionRay.set(origin,direction.normalize());
    if(interactionWalls.some(wall=>!wall.containsPoint(aim)&&interactionRay.intersectBox(wall,interactionHit)&&
      interactionHit.distanceTo(origin)<distance-.04))return Infinity;
    const ahead=camera.getWorldDirection(new THREE.Vector3()),toward=aim.clone().sub(camera.position);
    // A ceiling fan is above his view: turning towards it is enough, and anything else in reach goes first.
    if(entry.item?.kind==="fan"){
      ahead.setY(0).normalize();toward.setY(0).normalize();
      return entry.distance<.5||ahead.dot(toward)>.65?100+entry.distance:Infinity;
    }
    // A person counts by where he himself looks: beside or behind him the camera's direction says little.
    const facing=entry.facing??ahead.dot(toward.normalize());
    // Between two targets at the same angle, the one already named in the prompt stays.
    // The swing he sits on is always nearest: somebody he looks at goes before it.
    const under=state.sitting?.swingAnchor&&entry.item?.kind==="swing"?2:0;
    return facing>.65?under+entry.distance+32*(1-facing)-(entry.item&&entry.item===nearest?.item?.06:0):Infinity;
  };
  // Seated, a room's door is out of reach, and in a recliner so is everything beyond his arms.
  const reach=({type,item,reach:own})=>{
    if(own)return own;
    const plain=type==="door"&&item.kind==="door"&&!item.subtype;
    if(state.sitting)return item?.seated_reach||(plain||state.sitting.recliner?.9:1.55);
    return plain?2:1.55;
  };
  const found=items.filter(i=>i.distance<reach(i))
    .map(entry=>({...entry,score:score(entry)}))
    .filter(entry=>Number.isFinite(entry.score)).sort((a,b)=>a.score-b.score);
  // A door that stopped against him isn't done: until it is open or shut, E goes to it before any light switch.
  const stopped=found.some(({item})=>roomDoor(item)&&item.halted!=null&&item.target===item.progress&&item.progress>0&&item.progress<1);
  return indian.pick(stopped?found.filter(({type})=>type!=="light"):found,camera,nearest?.item);
}
function seats(){
  const result=[...nativeSeats];
  const table=metadata.layout.levels[0].furniture.find(f=>f.type==="dining_table")?.rect;
  for(const item of doorItems.filter(i=>i.subtype==="chair"&&!i.pack)){
    const point=item.object.getWorldPosition(new THREE.Vector3());
    result.push({name:item.id,position:[point.x,-point.z,0],height:.515,
      yaw:Math.atan2((table[0]+table[2])/2-point.x,(table[1]+table[3])/2+point.z)});
  }
  for(const level of metadata.layout.levels.filter(l=>!indian.covers(l.id)))for(const f of level.furniture){
    if(!["sofa","chair","bed","armchair","recliner"].includes(f.type)||!f.rect)continue;
    result.push({name:level.id+" "+f.type,rect:f.rect,position:[(f.rect[0]+f.rect[2])/2,(f.rect[1]+f.rect[3])/2,level.elevation],
      yaw:{N:Math.PI,S:0,E:-Math.PI/2,W:Math.PI/2}[f.back]??0,
      height:f.type==="bed"?.58:f.type==="sofa"?.52:.48});
  }
  if(!indian.covers("F5")){
    const a=metadata.layout.amenities;
    result.push({name:"north-facing swing",rect:a.swing.bench_rect,position:[(a.swing.bench_rect[0]+a.swing.bench_rect[2])/2,(a.swing.bench_rect[1]+a.swing.bench_rect[3])/2,3],yaw:0,height:.65});
    const sofa=a.gazebo.sofa_rect;
    result.push({name:"gazebo sofa",rect:sofa,position:[(sofa[0]+sofa[2])/2,(sofa[1]+sofa[3])/2,3],yaw:Math.PI,height:.52});
    for(const r of a.gazebo.chairs){
      const x=(r[0]+r[2])/2,y=(r[1]+r[3])/2;
      result.push({name:"gazebo chair",rect:r,position:[x,y,3],height:.52,
        yaw:Math.atan2(a.firepit.center[0]-x,a.firepit.center[1]-y)});
    }
  }
  return result.map((seat,index)=>seatFrame({...seat,id:seat.name+":"+index})).concat(indian.seats());
}
function nearbySeat(){
  if(!state.homeOpen)return null;
  const isBlocked=p=>blocked(p,metadata.colliders,WALK_RADIUS)||doorsBlock(p)||family.blocks(p);
  const swing=doorItems.find(d=>d.kind==="swing");
  return seats().filter(indian.free).filter(seat=>seat.name!=="north-facing swing"||!swing||(swing.target<.01&&swing.progress<.01))
    .filter(seat=>Math.hypot(state.position[0]-seat.front[0],state.position[1]-seat.front[1])<1.8)
    .map(seat=>seatApproach(state.position,seat,isBlocked)).filter(Boolean)
    .sort((a,b)=>a.distance-b.distance)[0];
}
function tone(kind){
  if(!state.sound)return;
  ensureAudio();
  const duration=kind==="step"?.10:kind==="sit"?.17:.28;
  const buffer=audio.createBuffer(1,Math.ceil(audio.sampleRate*duration),audio.sampleRate);
  const samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*Math.exp(-i/samples.length*5);
  const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
  source.buffer=buffer;filter.type="lowpass";filter.frequency.value=kind==="step"?650:kind==="sit"?1400:850;
  gain.gain.value=kind==="step"?.10:kind==="sit"?.035:.06;
  source.connect(filter);filter.connect(gain);gain.connect(audio.destination);source.start();
  source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
}
function ensureAudio(){
  audio ||= new AudioContext();
  if(audio.state==="suspended")audio.resume().catch(error=>{notify("Sound could not start: "+error.message);console.error(error);});
  if(ambience)return;
  const buffer=audio.createBuffer(1,audio.sampleRate*2,audio.sampleRate),samples=buffer.getChannelData(0);
  let previous=0;
  for(let i=0;i<samples.length;i++){previous=(previous+.02*(Math.random()*2-1))/1.02;samples[i]=previous*3.5;}
  ambience={};
  for(const [name,cutoff] of [["wind",300],["fire",950]]){
    const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
    source.buffer=buffer;source.loop=true;filter.type="lowpass";filter.frequency.value=cutoff;
    gain.gain.value=0;source.connect(filter);filter.connect(gain);gain.connect(audio.destination);source.start();
    ambience[name]=gain;
  }
}
function updateSound(){
  if(!ambience)return;
  const outside=state.position[2]>=2&&roomAt(state.position)==="Terrace";
  const pit=metadata.layout.amenities.firepit.center;
  const distance=Math.hypot(state.position[0]-pit[0],state.position[1]-pit[1],state.position[2]-3);
  ambience.wind.gain.setTargetAtTime(state.sound?(outside?.014:.002):0,audio.currentTime,.1);
  ambience.fire.gain.setTargetAtTime(state.sound&&state.fire?.016/Math.max(1,distance):0,audio.currentTime,.1);
}
function setRoomLight(item,on){
  const pack=packs.find(p=>p.name===item.room);
  if(!pack){notify("This room's lighting is unavailable.",60000);throw Error("Missing light pack: "+item.room);}
  item.on=on;pack.disabled=!on;blendLights();
  if($("room-light")?.value===item.room)$("room-light-on").checked=on;
}
function setupLightMenu(){
  const lights=controls.filter(c=>c.kind==="light");
  if(!lights.length)return;
  const label=document.createElement("label");label.textContent="Room lights";
  const select=document.createElement("select");select.id="room-light";
  for(const light of lights){
    const option=document.createElement("option");option.value=light.room;
    option.textContent=light.room.slice(0,2)+" / "+light.label;select.append(option);
  }
  select.value=lights.find(c=>c.room==="F4-Living")?.room||lights[0].room;label.append(select);
  const toggle=document.createElement("label");toggle.className="inline";toggle.textContent="This room's lamps";
  const input=document.createElement("input");input.id="room-light-on";input.type="checkbox";input.checked=true;toggle.append(input);
  select.onchange=()=>input.checked=lights.find(c=>c.room===select.value).on;
  input.onchange=()=>setRoomLight(lights.find(c=>c.room===select.value),input.checked);
  $("light-buttons").parentElement.append(label,toggle);
}
// Whether he can be left as he is now: not in the middle of a movement, and no remote on its way.
function mayLeave(){
  const {turn,used}=indian.hold;
  return !state.jump.active&&!stepAway&&!state.seatApproach&&!state.avatarTransition&&!state.seatStandPending&&recordedMotion.name!=="sit"&&
    !theater?.status.busy&&(!used||turn===1&&Math.abs(used.target-used.progress)<.003);
}
// Control goes to another person; the view glides there. A swing stops first.
function switchTo(person){
  const swing=state.sitting?.swingAnchor&&doorItems.find(d=>d.kind==="swing");
  if(swing&&(swing.target>.005||swing.progress>.005)){
    if(state.switching!==person)notify("Stopping the swing first.");
    swing.target=0;state.switching=person;return;
  }
  state.switching=null;
  glide={from:camera.position.clone(),turn:camera.quaternion.clone(),fov:camera.fov,t:0};
  keys.clear();state.touchWalk=[0,0];
  standingTurns.delete(state.avatar);
  family.current.body=takeOff();putOn(person.body);
  standingTurns.delete(state.avatar);
  if(state.mode==="first"&&!state.sitting&&!state.seatApproach&&!state.avatarTransition)state.yaw=state.avatarYaw;
  for(const leg of legs){leg.anchor=null;leg.previousNative=null;}
  state.cameraGround=null;behind.head=null;nearest=null;
  theater?.wear(state.avatar);family.become(person);tone("sit");
}
// After the camera has its place: from where the last person's view was, in half a second.
function glideView(dt){
  if(!glide)return;
  glide.t+=dt/.5;if(glide.t>=1){glide=null;return;}
  const k=glide.t*glide.t*(3-2*glide.t);
  camera.position.lerpVectors(glide.from,camera.position.clone(),k);camera.quaternion.slerpQuaternions(glide.turn,camera.quaternion.clone(),k);
  camera.fov=THREE.MathUtils.lerp(glide.fov,camera.fov,k);camera.updateProjectionMatrix();
  if(state.mode==="first"&&glide.t<.7)state.avatar.visible=true;
}
function interact(){
  const candidate=closest();if(!candidate){theater?.interact();return;}
  if(candidate.type==="person"){requestSwitch(candidate.person);return;}
  if(family.forbids(candidate)){notify("Ask a grown-up to help with the "+(candidate.item?.kind==="burner"?"stove.":"fire."));return;}
  if(candidate.type==="fire"){state.fire=!state.fire;$("fire").checked=state.fire;blendLights();notify(state.fire?"Gazebo fire on - visual concept only":"Gazebo fire off");tone("door");return;}
  if(candidate.type==="core"||candidate.type==="street"){candidate.act();return;}
  const item=candidate.item;
  if(roomDoor(item))item.mine=true;
  if(candidate.type==="water"){item.on=!item.on;item.object.visible=item.on;tone("door");return;}
  if(candidate.type==="light"){
    setRoomLight(item,!item.on);return;
  }
  if(item.locked&&core?.wants(item))return;
  if(item.locked){notify("Shared building core: outside this duplex walkthrough.");return;}
  if(nativeEntry&&!item.subtype&&["door","slider"].includes(item.kind)&&wouldMove(item)){
    const rooms=roomsBehindDoor(item).filter(p=>!roomModels.get(p.id).presented);
    if(rooms.length){
      if(pendingDoors.has(item))return;
      const members=item.pair?doorItems.filter(d=>d.pair===item.pair):[item];
      for(const member of members)pendingDoors.add(member);
      const person=family.current;
      notify("Preparing the room before opening the door...");
      prepareRooms(rooms).then(()=>{
        const next=closest();
        const sameDoor=next?.item===item||item.pair&&next?.item?.pair===item.pair;
        if(family.current===person&&sameDoor&&wouldMove(item))interact();
      }).catch(error=>{
        console.error("Door room preparation failed: "+item.id,error);
        notify("Could not prepare the room. Press E to retry. "+error.message,15000);
      }).finally(()=>{for(const member of members)pendingDoors.delete(member);});
      return;
    }
  }
  if(indian.use(item))return;
  const target=wouldMove(item);
  if(item.kind==="swing"&&target&&!state.sitting?.swingAnchor&&
    circleRect(state.position[0],state.position[1],item.sweep||metadata.layout.amenities.swing.sweep_rect,WALK_RADIUS)){
    notify("Sit on the stopped swing, or step outside its sweep before moving it.");return;
  }
  for(const member of item.pair?doorItems.filter(d=>d.pair===item.pair):[item])member.target=target;
  if(item.rival&&target)item.rival.target=0;
  if(item.tone!=="none")tone(item.tone||"door");
}
// stepAway: the step he takes out of a door's way. sweep: the doors he has just moved; until they have passed he doesn't walk into them.
let stepAway=null,sweep=null;
function roomDoor(item){return Boolean(item)&&!item.subtype&&!item.machine&&["door","slider"].includes(item.kind)&&item.solid!==false;}
// Whether a place lies in the way that is left to a door.
const swept=(p,item,radius=WALK_RADIUS)=>[...Array(25).keys()].some(i=>interactionCollision(p,item,item.progress+(item.target-item.progress)*i/24,radius));
// He has moved this door and stands where it has to go: the nearest free place on the same floor, behind him (he steps
// back with his face to the door) or, with his back to it, ahead of him.
function makeWay(item){
  const doors=item.pair?doorItems.filter(d=>d.pair===item.pair):[item],from=state.position,inWay=(p,radius)=>doors.some(d=>swept(p,d,radius));
  sweep={doors,left:4};stepAway=null;
  if(!inWay(from)||state.sitting||state.avatarTransition||state.seatApproach||state.jump.active||onStairs())return;
  const free=p=>!blocked(p,metadata.colliders,WALK_RADIUS)&&!doorsBlock(p)&&!family.blocks(p);
  let least=Infinity,step=null;
  for(let i=-12;i<=12;i++)for(let far=.05;far<(Math.abs(Math.abs(i)-7)<2?.35:.95);far+=.05){
    const turn=i*Math.PI/12,back=Math.abs(i)<9,off=back?turn:Math.PI-Math.abs(turn),yaw=state.avatarYaw+Math.PI+turn,at=share=>{
      const p=[from[0]+Math.sin(yaw)*far*share,from[1]+Math.cos(yaw)*far*share,from[2]];p[2]=stairHeight(...p);return p;
    },worth=far*((back?1:1.15)+.4*off*off);
    if(worth>=least)break;
    if(inWay(at(1),WALK_RADIUS+.01))continue;
    const n=Math.ceil(far/.05);
    if([...Array(n).keys()].every(k=>{const p=at((k+1)/n);return Math.abs(p[2]-from[2])<.02&&free(p);})){least=worth;step={to:at(1),back};}
    break;
  }
  if(step)stepAway={...step,doors,avatar:state.avatar};
}
// Returns how far he went.
function stepOut(dt,pace,free){
  if(stepAway&&(state.sitting||state.seatApproach||state.jump.active||stepAway.avatar!==state.avatar))stepAway=null;
  if(!stepAway)return 0;
  const from=state.position,x=stepAway.to[0]-from[0],y=stepAway.to[1]-from[1],left=Math.hypot(x,y),far=Math.min(left,dt*pace*WALK_SPEED*.7);
  if(left>1.2||left<.002){stepAway=null;return 0;}
  state.position=core?.walk(from,[x/left*far,y/left*far])||move(from,[x/left*far,y/left*far],metadata.colliders,free,WALK_RADIUS);
  const gone=Math.hypot(state.position[0]-from[0],state.position[1]-from[1]);
  if(gone<far*.3)stepAway=null;
  return gone;
}
function roomsBehindDoor(item){
  const r=item.rect,x=(r[0]+r[2])/2,y=(r[1]+r[3])/2;
  return metadata.pack_manifest.filter(p=>p.floor===item.floor&&!p.id.endsWith("shell")&&
    x>=p.rect[0]-.3&&x<=p.rect[2]+.3&&y>=p.rect[1]-.3&&y<=p.rect[3]+.3);
}
function requestSwitch(person){
  if(pendingPeople.has(person))return;
  pendingPeople.add(person);
  const current=family.current;
  moveOnFloor(floorOf(person.body.state.position[2]),async stillCurrent=>{
    const p=person.body.state.position;
    const rooms=metadata.pack_manifest.filter(d=>d.floor===floorOf(p[2])&&d.room===roomAt(p)&&
      !d.clay&&!roomModels.get(d.id).presented);
    if(nativeEntry&&rooms.length){notify("Preparing "+person.name+"'s room...");await prepareRooms(rooms);}
    const change=()=>{if(stillCurrent()&&family.current===current&&mayLeave())switchTo(person);};
    if(floorOf(p[2])==="F4")await awaitDuplexLighting(change);
    else change();
  }).catch(error=>{
    console.error("Person room preparation failed: "+person.name,error);
    notify("Could not prepare this room. Try switching again. "+error.message,15000);
  }).finally(()=>pendingPeople.delete(person));
}
async function prepareRooms(definitions,foreground=true){
  for(const p of definitions){
    urgentRooms.add(p.id);
    if(foreground)requestedRooms.set(p.id,(requestedRooms.get(p.id)||0)+1);
  }
  try{await Promise.all(definitions.map(loadPack));}
  finally{for(const p of definitions){
    if(foreground){
      const count=requestedRooms.get(p.id)-1;
      if(count)requestedRooms.set(p.id,count);else requestedRooms.delete(p.id);
    }
    if(!requestedRooms.has(p.id))urgentRooms.delete(p.id);
  }}
}
function prefetchRooms(now){
  if(!nativeEntry||!state.entered||!state.homeOpen||entryOutsidePending||state.menu||requestedRooms.size||roomPrefetching.size||now-lastRoomPrefetch<250)return;
  lastRoomPrefetch=now;
  const forward=(keys.has("KeyW")?1:0)-(keys.has("KeyS")?1:0)+state.touchWalk[1];
  const side=(keys.has("KeyD")?1:0)-(keys.has("KeyA")?1:0)+state.touchWalk[0];
  const length=Math.hypot(forward,side),ahead=state.position.slice();
  if(!length&&now-state.enteredAt<1000)return;
  if(length){
    ahead[0]+=3*(forward*Math.sin(state.yaw)+side*Math.cos(state.yaw))/length;
    ahead[1]+=3*(forward*Math.cos(state.yaw)-side*Math.sin(state.yaw))/length;
  }
  const nearby=metadata.pack_manifest.filter(p=>!p.clay&&!roomModels.get(p.id).presented&&
    !roomPrefetchFailures.has(p.id)&&roomDistance(p)<=4).sort((a,b)=>
      roomDistance(a,ahead)-roomDistance(b,ahead)||roomDistance(a)-roomDistance(b));
  const p=nearby[0];
  if(p){
    roomPrefetching.add(p.id);
    prepareRooms([p],false).catch(error=>{
      roomPrefetchFailures.add(p.id);
      console.error("Nearby room preparation failed: "+p.id,error);
      notify("Could not prepare "+placeLabel(metadata.layout,p.room)+". Use its door or Go to to retry.",15000);
    }).finally(()=>roomPrefetching.delete(p.id));
  }
}
function recline(){indian?.recliners.recline();}
function foldTray(){indian?.recliners.tray();}
function plainName(item){
  if(item.subtype==="chair")return "the dining chair";
  const readable=name=>name.replace(/\b(?:Living|Dining)\b/ig,word=>{
    const label=placeLabel(metadata.layout,word[0].toUpperCase()+word.slice(1).toLowerCase());
    return word===word.toLowerCase()?label.toLowerCase():label;
  }).replace(/\bmaster bed\b/ig,"master bedroom")
    .replace(/\bbed ([234])\b/ig,"bedroom $1").replace(/\bcommon WC\b/ig,"common bathroom");
  if(item.pair)return readable(item.pair_label);
  if(item.label&&!/^F[1-5] (door|slider)\d+$/.test(item.label))return readable(item.label);
  if(item.id==="F4 door8")return "the front door";
  if(item.kind==="swing")return "the swing";
  if(/washbasin cabinet/i.test(item.id))return "the washbasin cabinet";
  if(item.subtype==="wardrobe"){
    const position=[(item.rect[0]+item.rect[2])/2,(item.rect[1]+item.rect[3])/2,floorZ(item.floor)];
    return /bath|WC/i.test(roomAt(position))?"the washbasin cabinet":"the wardrobe";
  }
  if(item.subtype==="vanity")return "the washbasin cabinet";
  if(item.subtype==="cabinet")return "the kitchen cabinet";
  if(item.subtype==="fridge")return item.id.toLowerCase().includes("freezer")?"the freezer":"the fridge";
  if(item.subtype==="chair")return "the dining chair";
  if(item.id.includes("drawer"))return "the kitchen drawer";
  if(item.id==="F5 slider3")return "the terrace door";
  if(item.kind==="slider")return "the balcony sliding door";
  if(item.id.includes("BBQ"))return "the BBQ lid";
  if(item.id.includes("Oven"))return "the oven";
  const x=(item.rect[0]+item.rect[2])/2,y=(item.rect[1]+item.rect[3])/2;
  const level=metadata.layout.levels.find(l=>l.id===item.floor);
  const room=level.rooms.find(r=>x>=r.rect[0]-.16&&x<=r.rect[2]+.16&&y>=r.rect[1]-.16&&y<=r.rect[3]+.16&&
    (["bath","bedroom","theater"].includes(r.use)||r.name==="Home theater"));
  if(room)return "the "+readable(room.name.toLowerCase())+" door";
  return "the door";
}
function sit(){
  if(state.jump.active)return;
  if(state.seatStandPending)return;
  if(state.seatApproach){state.seatApproach=null;notify("Seat approach cancelled.");return;}
  if(state.sitting){
    if(recordedMotion.name==="sit"){notify("Finish sitting before standing up.");return;}
    const swing=state.sitting.swingAnchor&&doorItems.find(d=>d.kind==="swing");
    if(swing&&(swing.target>.005||swing.progress>.005)){
      swing.target=0;state.seatStandPending=true;notify("Stopping the swing before standing.");return;
    }
    if(!indian.standsClear()){state.seatStandPending=true;return;}
    const candidates=[state.sitting.standPoint,...state.sitting.standPoints];
    const free=candidates.find(p=>!blocked(p,metadata.colliders,WALK_RADIUS)&&!doorsBlock(p));
    if(!free){notify("Make room in front of the seat before standing up.");return;}
    family.clearSpot(free);
    state.avatarTransition={kind:"stand",from:[...state.position],seat:state.sitting,
      fromPelvis:state.pelvis.getWorldPosition(new THREE.Vector3())};
    state.position=[...free];state.sitting=null;tone("sit");return;
  }
  if(state.avatarTransition?.kind==="stand")return;
  const seat=nearbySeat();if(!seat)return;
  family.clearSpot(seat.standPoint);
  keys.clear();state.seatApproach={seat,stage:"walk"};
}
function settleSeat(seat){
  state.sitting={...seat};state.position=[...seat.position];tone("sit");
  state.seatApproach=null;
  state.avatarTransition={kind:"sit",from:[...seat.standPoint],seat,
    fromPelvis:state.pelvis.getWorldPosition(new THREE.Vector3())};
  const carrier=doorItems.find(i=>i.subtype==="chair"&&i.id===seat.name);
  if(carrier)state.sitting.carrier=carrier.id;
  if(seat.swing||seat.name==="north-facing swing"){
    const swing=doorItems.find(i=>i.kind==="swing");
    if(swing){
      swing.object.updateMatrixWorld(true);
      state.sitting.swingAnchor=swing.object.worldToLocal(v(seat.position[0],seat.position[1],3+seat.height));
      state.sitting.swingFrontAnchor=swing.object.worldToLocal(v(seat.front[0],seat.front[1],3+seat.height));
    }
  }
}
// While he turns his back to a seat and sits down the view turns with him, instead of all at once. Turning it the same way
// with the mouse or the arrow keys gets there sooner, not past the front; what is turned the other way stays turned.
// way: from the view to the front of the seat. left: what the view still turns by itself. hand: the speed of mouse and keys.
let seatTurn=null;
const seatTurning=t=>{
  const done=time=>{const s=Math.min(1,time/seatTurn.long);return s*s*(3-2*s);},now=done(seatTurn.time);
  return now<1?seatTurn.left*(done(seatTurn.time+t)-now)/(1-now):0;
};
function turnToSeat(dt){
  const seat=state.seatApproach?.stage==="turn"?state.seatApproach.seat:state.avatarTransition?.kind==="sit"?state.avatarTransition.seat:null;
  if(!seat){seatTurn=null;state.viewTurn=null;return;}
  const to=(yaw,from)=>Math.atan2(Math.sin(yaw-from),Math.cos(yaw-from));
  if(seatTurn?.seat!==seat){
    const body=to(seat.approachYaw,state.avatarYaw);
    let angle=to(seat.yaw,state.yaw);
    // Half a turn goes the way his body goes.
    if(Math.abs(angle)>2.6&&Math.abs(body)>.3&&angle*body<0)angle-=2*Math.PI*Math.sign(angle);
    seatTurn={seat,way:angle,left:angle,time:0,long:.45+.32*Math.abs(angle),yaw:state.yaw,hand:0};
  }
  const own=to(state.yaw,seatTurn.yaw);
  seatTurn.way-=own;seatTurn.left=THREE.MathUtils.clamp(seatTurn.way,Math.min(0,seatTurn.left),Math.max(0,seatTurn.left));
  if(dt>0)seatTurn.hand=THREE.MathUtils.damp(seatTurn.hand,own/dt,30,dt);
  const step=seatTurning(dt);
  seatTurn.time+=dt;seatTurn.left-=step;seatTurn.way-=step;seatTurn.yaw=state.yaw+=step;
  // The theater turns the view to its screen afterwards, unless he looks elsewhere himself.
  state.viewTurn=seatTurn.time>=seatTurn.long?null:Math.abs(own)>1e-6?"hand":"seat";
}
let roomCulling;
// Where the next E sends a door or drawer. One that stopped against him goes on once he has stepped clear, and back
// while he still stands in its way; otherwise two half-open leaves could shut him in. One that had hardly started
// goes back by itself.
function wouldMove(item){
  if(item.short===item.target)return 0;
  if(item.halted==null||item.target!==item.progress||item.progress<=0||item.progress>=1)return item.target>.5?0:1;
  for(let p=item.progress;p!==item.halted;){
    p=item.halted>p?Math.min(1,p+.02):Math.max(0,p-.02);
    if(interactionCollision(state.position,item,p,WALK_RADIUS))return 1-item.halted;
  }
  return item.halted;
}
// A bathroom's door and the door of its washbasin cabinet swing over the same floor. The bathroom's door goes first: it
// waits while an open cabinet door in its way shuts. The cabinet's door stops short of it. How far the cabinet can open is
// noted for every position of the bathroom's door.
// The fridge and the kitchen cabinet beside it can't stand open together: whichever he opens waits while the other shuts,
// and then opens all the way.
const LEAF_STEPS=50;
function leafCorners({rect,pivot,angle},progress){
  const c=Math.cos(angle*progress),s=Math.sin(angle*progress);
  return [[0,1],[2,1],[2,3],[0,3]].map(([i,j])=>{
    const x=rect[i]-pivot[0],y=rect[j]-pivot[1];return [pivot[0]+x*c-y*s,pivot[1]+x*s+y*c];
  });
}
function leavesMeet(a,b){
  return ![a,b].some(leaf=>[0,1].some(i=>{
    const x=leaf[i+1][0]-leaf[i][0],y=leaf[i+1][1]-leaf[i][1],gap=.01*Math.hypot(x,y);
    const along=corners=>corners.map(p=>p[0]*x+p[1]*y),one=along(a),other=along(b);
    return Math.max(...one)+gap<Math.min(...other)||Math.max(...other)+gap<Math.min(...one);
  }));
}
// "items" are those of one or more whole floors that have just been added.
function pairLeaves(items=doorItems){
  const leaves=items.filter(d=>d.pack&&d.kind==="door"&&d.solid!==false),steps=[...Array(LEAF_STEPS+1).keys()].map(i=>i/LEAF_STEPS);
  // How far flap can open for every position of door.
  const freeBeside=(door,flap)=>{
    const flaps=steps.map(p=>leafCorners(flap,p));
    return steps.map(p=>{
      const leaf=leafCorners(door,p),met=flaps.findIndex(corners=>leavesMeet(leaf,corners));
      return met<0?1:Math.max(0,met-1)/LEAF_STEPS;
    });
  };
  for(const flap of leaves.filter(d=>d.subtype==="cabinet"))for(const door of leaves.filter(d=>(!d.subtype||d.subtype==="fridge")&&!d.machine&&d.floor===flap.floor)){
    if(Math.hypot(door.pivot[0]-flap.pivot[0],door.pivot[1]-flap.pivot[1])>2||door.z0>=flap.z1||flap.z0>=door.z1)continue;
    const free=freeBeside(door,flap);
    if(free.every(p=>p===1))continue;
    (door.flaps??=[]).push({flap,free});
    if(door.subtype==="fridge"){(flap.flaps??=[]).push({flap:door,free:freeBeside(flap,door)});door.rival=flap;flap.rival=door;}
    else flap.beside={door,free};
  }
}
const leastFree=(free,{progress:a,target:b})=>Math.min(...free.slice(Math.floor(Math.min(a,b)*LEAF_STEPS),Math.ceil(Math.max(a,b)*LEAF_STEPS)+1));
function givesWay(item){
  if(item.target===item.progress){item.asked=null;return false;}
  for(const {flap,free} of item.flaps||[]){
    if(flap.progress<=leastFree(free,item)){if(item.asked===flap)item.asked=null;continue;}
    if(item.asked!==flap){item.asked=flap;flap.target=0;notify(plainName(flap).replace(/^t/,"T")+" closes first.");}
    // It was stopped or opened again: so this door stays as it is.
    else if(flap.target!==0)item.target=item.progress;
    item.v=0;return true;
  }
  if(!item.beside||item.target<item.progress)return false;
  const {door,free}=item.beside,most=leastFree(free,door);
  if(item.target<=most)return false;
  if(door.target!==door.progress){item.v=0;return true;}
  item.target=item.short=Math.max(item.progress,most);
  return false;
}
function updateDoors(dt){
  if(sweep&&((sweep.left-=dt)<0||sweep.doors.every(d=>Math.abs(d.target-d.progress)<.02)))sweep=null;
  for(const item of doorItems){
    if(item.mine&&item.target!==item.progress){item.mine=false;makeWay(item);}
    if(indian.moves(item,dt,family)||givesWay(item))continue;
    const carried=state.sitting?.carrier===(item.node||item.id);
    if(carried&&!item.pack&&Math.abs(item.target-item.progress)>.001){
      item.target=item.progress;notify("Stand up before moving the chair.");
    }
    const next=indian.next(item,dt);
    if(item.kind!=="swing"&&!carried&&interactionCollision(state.position,item,next,WALK_RADIUS)&&!interactionCollision(state.position,item,item.progress,WALK_RADIUS)){
      if(stepAway?.doors.includes(item)){item.v=0;continue;}
      item.halted=item.target>.5?1:0;item.target=Math.abs(item.progress+item.halted-1)<.12?1-item.halted:item.progress;item.v=0;notify("Step clear of the moving door or drawer, then press E again.");continue;
    }
    if(item.kind!=="swing"&&item.solid!==false&&next!==item.progress&&family.holds(item)){item.v=0;continue;}
    item.progress=next;
    if(item.kind==="door"||item.kind==="hinge"){
      const axis=item.kind==="hinge"?v(...item.axis):new THREE.Vector3(0,1,0);
      item.object.quaternion.copy(item.rest)[item.pack?"premultiply":"multiply"](new THREE.Quaternion().setFromAxisAngle(axis,item.angle*next));
    }else if(item.kind==="swing"){
      const angle=Math.sin(performance.now()*.0018)*item.angle*next;
      item.object.quaternion.copy(item.rest)[item.pack?"premultiply":"multiply"](new THREE.Quaternion().setFromAxisAngle(v(...item.axis),angle));
      if(state.sitting?.swingAnchor){
        item.object.updateMatrixWorld(true);
        const point=item.object.localToWorld(state.sitting.swingAnchor.clone());
        state.position=[point.x,-point.z,3];state.sitting.height=point.y-3;state.sitting.swingAngle=angle;
        const front=item.object.localToWorld(state.sitting.swingFrontAnchor.clone());
        state.sitting.front=[front.x,-front.z,3];state.sitting.position=[...state.position];
      }
    }else item.object.position.copy(item.origin).addScaledVector(v(...item.delta),next);
  }
  indian.settle(dt);
}
function initializeLegs(){
  state.avatar.updateMatrixWorld(true);
  state.avatar.traverse(object=>{if(object.isSkinnedMesh)object.skeleton.update();});
  const sole=new THREE.Box3().setFromObject(state.avatar,true).min.y;
  state.pelvis=bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 Pelvis").obj;
  const idle=state.pelvis.getWorldPosition(new THREE.Vector3()).sub(state.avatar.position);
  state.idlePelvisHeight=idle.y;state.idlePelvisOffset=new THREE.Vector3(idle.x,0,idle.z);
  for(const side of ["L","R"]){
    const get=name=>bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 "+side+" "+name)?.obj;
    const hip=get("Thigh"),knee=get("Calf"),ankle=get("Foot"),toe=get("Toe0");
    if(!hip||!knee||!ankle||!toe)throw Error("The visitor rig is missing a complete leg");
    const h=hip.getWorldPosition(new THREE.Vector3()),k=knee.getWorldPosition(new THREE.Vector3()),a=ankle.getWorldPosition(new THREE.Vector3());
    legs.push({hip,knee,ankle,toe,toeRest:toe.quaternion.clone(),floorRotation:ankle.getWorldQuaternion(new THREE.Quaternion()),
      upper:h.distanceTo(k),lower:k.distanceTo(a),anchor:null,
      footwear:footwearMeshes.map(({mesh,vertices})=>{
        const joints=new Set(mesh.skeleton.bones.flatMap((bone,index)=>
          new RegExp("^Bip01 "+side+" (Foot|Toe0)").test(bone.name.replaceAll("_"," "))?[index]:[]));
        const {skinIndex,skinWeight}=mesh.geometry.attributes;
        return {mesh,vertices:vertices.filter(index=>{
          let weight=0;
          for(let component=0;component<4;component++)if(joints.has(skinIndex.getComponent(index,component)))
            weight+=skinWeight.getComponent(index,component);
          return weight>=.5;
        })};
      }),
      previousNative:null,offset:new THREE.Vector3(),
      ankleHeight:a.y-sole,stance:false,contactError:0,reachError:0});
  }
  }
  function footSoleHeight(leg){
    let minimum=Infinity;const point=new THREE.Vector3();
    for(const {mesh,vertices} of leg.footwear){
      mesh.skeleton.update();
      for(const index of vertices){
        point.fromBufferAttribute(mesh.geometry.attributes.position,index);
        mesh.applyBoneTransform(index,point).applyMatrix4(mesh.matrixWorld);
        minimum=Math.min(minimum,point.y);
      }
    }
    if(!Number.isFinite(minimum))throw Error("Missing skinned shoe contact points");
    return minimum;
  }
function aimBone(bone,child,target){
  const position=bone.getWorldPosition(new THREE.Vector3());
  const from=child.getWorldPosition(new THREE.Vector3()).sub(position).normalize();
  const to=target.clone().sub(position).normalize();
  const desired=new THREE.Quaternion().setFromUnitVectors(from,to).multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(desired));
  bone.updateMatrixWorld(true);
}
function groundAt(point){
  const floor=stairHeight(point.x,-point.z,state.position[2]);
  const level=metadata.layout.levels.find(l=>l.id===floorOf(floor));
  const tray=level?.furniture.find(f=>f.type==="shower"&&point.x>f.rect[0]&&point.x<f.rect[2]&&
    -point.z>f.rect[1]&&-point.z<f.rect[3]);
  return tray?level.elevation+.06:floor;
}
// Where the foot of a child hangs when the seat is too high for it: the thigh lies on the seat and the shin hangs from
// its edge. Null when the foot reaches the floor, and for whoever is as tall as a grown-up.
function hangingFoot(leg,hip,seat,out){
  if(state.size>.9||seat.ring||seat.recliner)return null;
  const yaw=state.avatarYaw,ahead=new THREE.Vector3(Math.sin(yaw),0,-Math.cos(yaw)),side=new THREE.Vector3(-ahead.z,0,ahead.x);
  const drop=THREE.MathUtils.clamp(hip.y-seat.position[2]-seat.height-.055*state.size,0,leg.upper*.5);
  const swing=(9+4*Math.sin(leg.sway*2.1)*(.55+.45*Math.sin(leg.sway*.37)))*Math.PI/180;
  const foot=hip.clone().addScaledVector(ahead,Math.sqrt(leg.upper**2-drop**2)+leg.lower*Math.sin(swing))
    .addScaledVector(side,out*.02);
  foot.y=hip.y-drop-leg.lower*Math.cos(swing);
  return foot.y>seat.position[2]+leg.ankleHeight+.015?foot:null;
}
// The ground under one foot on the street, from heel to toe: how steep it is, and how high the sole lies at the ankle.
function groundUnderFoot(ankle,facing){
  const heights=[-.05,0,.05,.10,.15].map(ahead=>groundAt(ankle.clone().addScaledVector(facing,ahead)));
  const slope=(heights[4]-heights[0])/.20,line=i=>heights[0]+slope*.05*i;
  return {height:line(1)+Math.max(...heights.map((height,i)=>height-line(i))),angle:Math.atan(slope)};
}
function correctRecordedFeet(dt){
  const facing=new THREE.Vector3(Math.sin(state.avatarYaw),0,-Math.cos(state.avatarYaw));
  for(const leg of legs){
    const seat=indian.footFrame(state.sitting||state.avatarTransition?.seat||state.seatApproach?.seat);
    const native=leg.ankle.getWorldPosition(new THREE.Vector3());
    const approachNeedsClearance=state.seatApproach&&seat&&
      (native.x-seat.front[0])*seat.forward[0]+(-native.z-seat.front[1])*seat.forward[1]<.16;
    if(seat&&(!state.seatApproach||approachNeedsClearance)){
      const original=leg.ankle.getWorldPosition(new THREE.Vector3()),hip=leg.hip.getWorldPosition(new THREE.Vector3());
      const target=v(...seatedFootTarget([original.x,-original.z,original.y],[hip.x,-hip.z,hip.y],
        seat,leg.ankleHeight,leg.upper+leg.lower));
      if(state.seatApproach)target.y=Math.max(original.y,target.y);
      const heading=indian.plant(leg,target,dt);
      const rotation=state.seatApproach?leg.ankle.getWorldQuaternion(new THREE.Quaternion()):
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI-heading).multiply(leg.floorRotation);
      leg.sway=(leg.sway??legs.indexOf(leg)*2.6)+dt;
      const hanging=hangingFoot(leg,hip,seat,legs.indexOf(leg)?1:-1);
      if(hanging){
        const up=state.sitting&&(recordedMotion.name==="seated"||recordedMotion.through>.6);
        leg.hang=leg.hang==null?+(recordedMotion.name==="seated"):THREE.MathUtils.clamp(leg.hang+(up?dt/.45:-dt/.25),0,1);
        const share=leg.hang*leg.hang*(3-2*leg.hang);
        target.lerp(hanging,share);
        rotation.premultiply(new THREE.Quaternion().setFromAxisAngle(facing.clone().cross(new THREE.Vector3(0,-1,0)).normalize(),share*.24));
      }
      const solution=twoBoneKnee(hip.toArray(),target.toArray(),leg.upper,leg.lower,facing.toArray());
      aimBone(leg.hip,leg.knee,new THREE.Vector3(...solution.knee));
      aimBone(leg.knee,leg.ankle,new THREE.Vector3(...solution.ankle));
      leg.ankle.quaternion.copy(leg.ankle.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rotation));
      if(!state.seatApproach)leg.toe.quaternion.copy(leg.toeRest);
      leg.ankle.updateMatrixWorld(true);
      leg.stance=false;leg.anchor=null;leg.previousNative=null;leg.offset.set(0,0,0);
      leg.contactError=leg.ankle.getWorldPosition(new THREE.Vector3()).distanceTo(target);
      leg.reachError=solution.reachError;continue;
    }
    const original=leg.ankle.getWorldPosition(new THREE.Vector3());
    // The recorded steps are made for a flat floor. Outside the ground rises and falls within one step.
    const under=state.position[2]<-8.5&&!state.seatApproach&&!state.jump.active?groundUnderFoot(original,facing):null;
    const floor=under?state.position[2]:groundAt(original);
    const sole=state.seatApproach?footSoleHeight(leg):null;
    const ground=floor+(sole==null?leg.ankleHeight:original.y-sole);
    const velocity=leg.previousNative?Math.hypot(original.x-leg.previousNative.x,original.z-leg.previousNative.z)/dt:0;
    leg.previousNative=original.clone();
    const stance=!state.sitting&&!state.jump.active&&original.y<=ground+.035&&velocity<.45;
    leg.stance=stance;leg.contactError=0;leg.reachError=0;
    const desired=new THREE.Vector3();
    if(stance){
      if(!leg.anchor)leg.anchor=original.clone();
      const vertical=ground-original.y;
      if(onStairs()||Math.abs(vertical)<.06)desired.y=THREE.MathUtils.clamp(vertical,-.05,.20);
      const slide=new THREE.Vector3(leg.anchor.x-original.x,0,leg.anchor.z-original.z);
      if(slide.length()>.08)leg.anchor.lerp(original,1-Math.exp(-8*dt));
      desired.add(slide.clampLength(0,.045));
    }else leg.anchor=null;
    if(sole!=null&&sole<floor)desired.y=Math.max(desired.y,floor-sole);
    const rise=under?THREE.MathUtils.clamp(under.height-floor,-.14,.14):0;
    const near=under?THREE.MathUtils.clamp(1-(original.y-ground)/.07,0,1):0;
    leg.rise=THREE.MathUtils.lerp(leg.rise||0,rise,1-Math.exp(-60*dt));
    leg.tilt=THREE.MathUtils.lerp(leg.tilt||0,near*(under?.angle||0),1-Math.exp(-30*dt));
    leg.offset.lerp(desired,1-Math.exp(-20*dt));
    if(sole!=null)leg.offset.y=desired.y;
    if(leg.offset.lengthSq()<1e-8&&Math.abs(leg.rise)<1e-4&&Math.abs(leg.tilt)<1e-3)continue;
    const target=original.clone().add(leg.offset);target.y+=leg.rise;
    const rotation=leg.ankle.getWorldQuaternion(new THREE.Quaternion());
    if(leg.tilt)rotation.premultiply(new THREE.Quaternion().setFromAxisAngle(facing.clone().cross(new THREE.Vector3(0,1,0)).normalize(),leg.tilt));
    const hip=leg.hip.getWorldPosition(new THREE.Vector3());
    const solution=twoBoneKnee(hip.toArray(),target.toArray(),leg.upper,leg.lower,facing.toArray());
    aimBone(leg.hip,leg.knee,new THREE.Vector3(...solution.knee));
    aimBone(leg.knee,leg.ankle,new THREE.Vector3(...solution.ankle));
    leg.ankle.quaternion.copy(leg.ankle.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rotation));
    leg.ankle.updateMatrixWorld(true);
    leg.contactError=leg.ankle.getWorldPosition(new THREE.Vector3()).distanceTo(target);
    leg.reachError=solution.reachError;
  }
}
const standingTurns=new WeakMap();
function standingAvatarHeading(dt,moving,other){
  const eligible=!moving&&!other&&state.mode==="first"&&!state.menu&&!state.sitting&&
    !state.seatApproach&&!state.avatarTransition&&!state.seatStandPending&&!state.jump.active;
  if(!eligible)standingTurns.delete(state.avatar);
  const heading=!moving&&!other&&!state.sitting&&state.seatApproach?.stage!=="turn"&&theater
    ?theater.heading(state.avatarYaw,dt):state.avatarYaw;
  if(heading!==state.avatarYaw||!other&&theater?.status.busy){
    standingTurns.delete(state.avatar);return heading;
  }
  if(!eligible)return heading;
  const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
  const difference=wrap(state.yaw-state.avatarYaw);
  if(Math.abs(difference)<.005){standingTurns.delete(state.avatar);return state.avatarYaw;}
  let turn=standingTurns.get(state.avatar);
  if(!turn){
    if(Math.abs(difference)<=40*Math.PI/180)return state.avatarYaw;
    turn={from:state.avatarYaw,target:state.avatarYaw+difference,elapsed:0};
    standingTurns.set(state.avatar,turn);
  }
  const retarget=wrap(state.yaw-turn.target);
  if(Math.abs(retarget)>.2){turn.from=state.avatarYaw;turn.elapsed=0;}
  turn.target+=retarget;
  turn.elapsed=Math.min(.4,turn.elapsed+dt);
  const t=turn.elapsed/.4,smooth=t*t*(3-2*t);
  if(t===1)standingTurns.delete(state.avatar);
  return turn.from+(turn.target-turn.from)*smooth;
}
// "other": somebody nobody controls now, with the point he or she looks at. They are always drawn.
function animateAvatar(moving,dt,distance,direction,other=null){
  if(!state.avatar)return;
  const previousYaw=state.avatarYaw;
  const standingYaw=standingAvatarHeading(dt,moving,other);
  if(state.sitting){
    const seat=state.sitting;
    const t=recordedMotion.name==="sit"?recordedMotion.through:1;
    state.avatarYaw=indian.facing(seat,t);
  }
  else if(state.seatApproach?.stage==="turn"){
    const target=state.seatApproach.seat.approachYaw;
    const difference=Math.atan2(Math.sin(target-state.avatarYaw),Math.cos(target-state.avatarYaw));
    state.avatarYaw+=difference*(1-Math.exp(-12*dt));
    if(Math.abs(difference)<.035)settleSeat(state.seatApproach.seat);
  }
  else if(moving&&stepAway?.back&&!other);
  else if(moving){
    const target=Math.atan2(direction.x,-direction.z);
    const difference=Math.atan2(Math.sin(target-state.avatarYaw),Math.cos(target-state.avatarYaw));
    state.avatarYaw+=difference*(1-Math.exp(-8*dt));
  }else state.avatarYaw=standingYaw;
  state.avatar.position.copy(v(...state.position));
  state.avatar.position.y+=state.jump.height;
  state.avatar.rotation.set(state.sitting?.swingAngle||0,Math.PI-state.avatarYaw,0);
  const shown=Boolean(other)||state.mode==="third";
  state.avatar.visible=shown;
  for(const bone of bones)bone.obj.quaternion.copy(state.menu&&bone.posed||bone.rest);
  seatedGaze.release();
  recordedMotion?.update(dt,distance/dt,(state.avatarYaw-previousYaw)/dt,Boolean(state.sitting),state.menu,Boolean(stepAway?.back)&&!other);
  if(!state.menu)for(const bone of bones)(bone.posed??=new THREE.Quaternion()).copy(bone.obj.quaternion);
  const transition=state.avatarTransition;
  if(transition){
    const tail=transition.kind==="stand"&&recordedMotion.name==="idle"&&
      recordedMotion.actions.get("stand").getEffectiveWeight()>.001;
    if(moving||recordedMotion.name!==transition.kind&&!tail)state.avatarTransition=null;
    else{
      const blend=tail?1:recordedMotion.carried;
      state.avatar.position.copy(v(...transition.from).lerp(v(...state.position),blend));
    }
  }
  if(state.sitting){
    state.avatar.updateMatrixWorld(true);
    const pelvis=bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 Pelvis");
    if(pelvis){
      if(!state.avatarTransition)
        state.avatar.position.y+=state.position[2]+state.sitting.height+.10*state.size-pelvis.obj.getWorldPosition(new THREE.Vector3()).y;
    }
  }
  if(state.sitting||state.avatarTransition){
      state.avatar.updateMatrixWorld(true);
      const pelvis=bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 Pelvis").obj;
      const actual=pelvis.getWorldPosition(new THREE.Vector3());
      const transition=state.avatarTransition;
      const blend=transition&&recordedMotion.name===transition.kind?recordedMotion.carried:1;
      const desired=v(...state.position);
      desired.y+=transition?.kind==="stand"?state.idlePelvisHeight:state.sitting.height+.10*state.size;
      if(transition?.kind==="stand")desired.add(state.idlePelvisOffset.clone().applyQuaternion(state.avatar.quaternion));
      if(transition)desired.lerpVectors(transition.fromPelvis,desired.clone(),blend);
      state.avatar.position.y+=desired.y-actual.y;
      state.avatar.position.x+=desired.x-actual.x;state.avatar.position.z+=desired.z-actual.z;
  }
  state.avatar.updateMatrixWorld(true);
  correctRecordedFeet(dt);
  const seated=recordedMotion.name==="seated",free=Boolean(state.sitting)&&(Boolean(other)||!theater?.handling);
  const target=other?theater?.shows(state.position)||other.target:theater?.watching;
  const up=free&&(seated||recordedMotion.name==="sit"&&recordedMotion.through>.6),recliner=Boolean(state.sitting?.recliner);
  indian.recliners.follow(dt,{settled:seated,up,target});
  seatedGaze.update(dt,{yaw:state.avatarYaw,shown,target,seat:free&&seated&&!recliner?state.sitting:null,
    up:up&&!recliner,
    clear:(from,direction)=>{cast.set(from,direction);return solidDistance(.001,1);}});
  if(!other)applyEnvironment();
}
// The camera and headroom rays ask the solids through search trees, so a ray costs about the same however detailed the
// furniture is, and hits the same surfaces as the plain test. Trees need finished geometry: load() builds them after the
// last change to it, and a solid added later gets its tree in one of the next frames (until then it is tested plainly).
function indexSolids(most=Infinity,meshes=solidMeshes){
  for(const {geometry} of meshes){
    if(!geometry||geometry.boundsTree||(geometry.index??geometry.attributes.position).count<300)continue;
    geometry.boundsTree=new MeshBVH(geometry,{indirect:true});
    if(--most<1)return;
  }
}
// Distance to the first solid between near and far along the ray set in cast, or Infinity.
// struck: what the last solidDistance met, and struckAt where.
let struck=null,struckAt=null;
function solidDistance(near,far,meshes=solidMeshes){
  if(state.ready)indexSolids(1);
  cast.near=near;cast.far=far;cast.firstHitOnly=true;
  let distance=Infinity;
  for(let i=0;i<meshes.length;i++){
    const mesh=meshes[i],ball=meshes.balls?.[i];
    if(!mesh.geometry||ball&&(cast.ray.distanceSqToPoint(ball.center)>ball.radius**2||ball.center.distanceTo(cast.ray.origin)>ball.radius+cast.far))continue;
    const hits=[];acceleratedRaycast.call(mesh,cast,hits);
    for(const hit of hits)if(hit.distance<distance){cast.far=distance=hit.distance;struck=mesh;struckAt=hit;}
  }
  return distance;
}
// The first solid, or the first mesh of "part", at most depth below each point: {y,object} or null. Null instead of the list: not yet. The points are close together.
function solidBelow(points,depth,part=null){
  const area=new THREE.Box3().setFromPoints(points),box=new THREE.Box3(),down=new THREE.Vector3(0,-1,0);area.min.y-=depth;
  const own=[];part?.traverse(mesh=>{if(mesh.isMesh&&mesh.name!=="Seat shadow"){own.push(mesh);mesh.geometry.boundsTree??=new MeshBVH(mesh.geometry,{indirect:true});}});
  const near=part?own:solidMeshes.filter(mesh=>{
    if(!mesh.geometry||mesh.isInstancedMesh)return Boolean(mesh.geometry);
    if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
    mesh.updateWorldMatrix(true,false);return box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld).intersectsBox(area);
  });
  // Without its search tree a large mesh takes far too long: indexSolids builds one a frame, so ask again a little later.
  if(near.some(({geometry})=>!geometry.boundsTree&&(geometry.index??geometry.attributes.position).count>=300)){indexSolids(1);return null;}
  return points.map(point=>{
    cast.set(point,down);cast.near=0;cast.far=depth;cast.firstHitOnly=true;let best=null;
    for(const mesh of near){
      const hits=[];acceleratedRaycast.call(mesh,cast,hits);
      for(const hit of hits)if(!best||hit.distance<best.distance){best={distance:hit.distance,y:hit.point.y,object:mesh};cast.far=hit.distance;}
    }
    return best;
  });
}
// The solids that touch a ball round center: the camera looks round him many times a frame, and most of the home is too far
// away. "balls" are the spheres round them, for solidDistance to leave out what a line misses.
function solidsNear(center,radius){
  const near=[];near.balls=[];
  for(const mesh of solidMeshes){
    const {geometry,isInstancedMesh,matrixWorld}=mesh;let ball=null;
    if(!geometry)continue;
    if(!isInstancedMesh){
      if(!geometry.boundingSphere)geometry.computeBoundingSphere();
      ball=geometry.boundingSphere.clone().applyMatrix4(matrixWorld);
      if(ball.center.distanceTo(center)>=ball.radius+radius)continue;
    }
    near.push(mesh);near.balls.push(ball);
  }
  return near;
}
const streetBounds=()=>streetBoxes.bounds?.from===streetSolids()?streetBoxes.bounds.list:(streetBoxes.bounds={from:streetBoxes.list,
  list:streetBoxes.list.map(([x0,y0,z0,x1,y1,z1])=>new THREE.Box3(v(x0,y1,z0),v(x1,y0,z1)))}).list;
// Posts, pipes and cables that stand alone: he is seen past them on both sides, so the camera may stay behind them.
// Where the line leaves such a thing that it meets at distance, or 0 if the thing is wider or longer (19 cm, a cable 3).
const POST=[.06,.13,.2,.32],CABLE=[.01,.025,.04],NEAR_LENS=.75,MIDDLE=[[0,0],[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[1,-1],[-1,1],[1,1]];
function pastSlim(head,way,distance,reach,meshes,widths){
  const up=THREE.Object3D.DEFAULT_UP,across=way.clone().cross(up).normalize();
  const free=(axis,aside,deep=.25)=>{cast.set(head,way.clone().applyAxisAngle(axis,Math.atan(aside/distance)));return solidDistance(Math.max(.025,distance-.2),Math.min(reach,distance+deep),meshes)===Infinity;};
  const [a,b,c,alone=c]=widths;
  if(![up,across].some(axis=>[1,-1].every(side=>free(axis,side*c)&&(free(axis,side*b,.7)||free(axis,side*c,.7))&&(alone===c||free(axis,side*alone)))&&(free(axis,b)&&free(axis,-b)||free(axis,a)||free(axis,-a))))return 0;
  cast.set(head.clone().addScaledVector(way,distance+.35),way.clone().negate());
  const back=solidDistance(0,.36,meshes);
  return back<Infinity&&back>.01?distance+.35-back:0;
}
// Bathrooms are small, and the shower head hangs at the camera's height. How many of nine lines through the middle of the
// picture from place towards aim meet something close to the camera, nearer than he is; one sees through a shower screen.
function coveredFrom(place,aim,distance,meshes){
  const view=aim.clone().sub(place).normalize(),aside=view.clone().cross(THREE.Object3D.DEFAULT_UP).normalize(),over=aside.clone().cross(view),wide=Math.tan(THREE.MathUtils.degToRad(behind.at.fov/2))*.3;
  return MIDDLE.filter(([a,b])=>{
    cast.set(place,view.clone().addScaledVector(aside,a*wide*camera.aspect).addScaledVector(over,b*wide).normalize());
    return solidDistance(.01,Math.min(NEAR_LENS,distance),meshes)<Infinity&&!/clear glass/.test(struck.material.name);
  }).length;
}
// How far the camera can go from his head along offset before a wall, a window or furniture is in the way. met.slim: what
// it passes on the way there, from where to where. met.leaf: only leaves are in the way.
function openBehind(head,offset,meshes,seen,widths=POST,met={}){
  const reach=offset.length(),way=offset.clone().normalize(),slim=met.slim=[];let solid,past=.015;
  do{
    cast.set(head,way);solid=solidDistance(past+.01,reach,meshes);met.leaf=solid<Infinity&&/leaf|foliage/.test(struck.material.name);
    past=solid<Infinity&&slim.length<2?pastSlim(head,way,solid,reach,meshes,widths):0;
    if(past)slim.push([solid,past]);
  }while(past);
  cast.set(head,way);
  let distance=solid<Infinity?Math.max(.12,solid-.12):reach;
  for(const box of onStreet()?streetBounds():cameraBounds){
    const hit=cast.ray.intersectBox(box,new THREE.Vector3());
    if(hit)distance=Math.min(distance,Math.max(.12,hit.distanceTo(head)-.12));
  }
  if(seen&&distance<reach-.001)seen.push({age:0,at:cast.ray.at(distance+.12,new THREE.Vector3())});
  return distance;
}
// The camera's place behind him: "at" is where it is eased to from room to room, "rate" how fast that changes. It slides
// in behind him where a door frame would come between them, and moves back out slowly. SOON are the next moments, in
// seconds: he goes on walking and turning as he does now, so the camera already comes closer, at PULL metres a second,
// for the wall that will be behind him then, and is there in time.
const behind={head:null,at:{back:0,side:0,up:0,fov:0,share:1,focus:0,film:0},rate:{back:0,side:0,up:0,fov:0,share:0,focus:0,film:0},far:0,goal:0,speed:0,yaw:0,turn:0,lobby:false,seen:[],aside:[0,0]};
const SOON=[.05,.1,.16,.23,.31,.4,.5],PULL=2.4,MAX_PULL=14.5,SEAT_PULL=20,CLOSE=.55;
// Edges beside the line from his head to the camera, by angle: each lets the camera out by SLOPE metres a radian. So it is
// already coming in while an edge swings towards the line, and not only when it gets there.
const BESIDE=[.08,.17,.28,.42,.6,.85],SLOPE=2.6;
function roomBeside(head,way,meshes,dt,slope){
  const reach=way.length(),up=THREE.Object3D.DEFAULT_UP,across=way.clone().cross(up).normalize();
  behind.seen=behind.seen.filter(point=>(point.age+=dt)<.4);
  for(const angle of BESIDE)for(const side of [-angle,angle])openBehind(head,way.clone().applyAxisAngle(up,side),meshes,behind.seen);
  for(const angle of [-.4,-.18,.18,.4])openBehind(head,way.clone().applyAxisAngle(across,angle),meshes,behind.seen);
  let room=reach;const to=new THREE.Vector3();
  for(const {at} of behind.seen){to.subVectors(at,head);room=Math.min(room,to.length()-.12+slope*to.angleTo(way));}
  return Math.max(.12,room);
}
// Where key will be after t seconds on its way to want, and how fast it is then: a start and an end without a jolt.
function eased(key,want,t){
  const pace=key==="share"?9:key==="film"?4:7,from=behind.at[key]-want,push=behind.rate[key]+pace*from,left=Math.exp(-pace*t);
  return [want+(from+push*t)*left,(push-pace*(from+push*t))*left];
}
function placeBehind(head,forward,want,dt){
  const moved=behind.head?head.clone().sub(behind.head):null,cut=!moved||moved.length()>.8;
  const ease=(key,to)=>{[behind.at[key],behind.rate[key]]=cut?[to,0]:eased(key,to,dt);};
  for(const key of ["back","side","up","fov","focus"])ease(key,want[key]);
  const up=THREE.Object3D.DEFAULT_UP,right=new THREE.Vector3(Math.cos(state.yaw),0,Math.sin(state.yaw)).multiplyScalar(Math.min(1,camera.aspect));
  const offset=(share,after=0,turn=0)=>{
    const [back,side,rise]=["back","side","up"].map(key=>eased(key,want[key],after)[0]);
    const result=forward.clone().multiplyScalar(-back).addScaledVector(right,side*share);result.y+=rise;return result.applyAxisAngle(up,-turn);
  };
  const walks=!state.sitting&&!state.avatarTransition,meshes=behind.near=solidsNear(head,4.4),soon=[];
  behind.turn=!cut&&dt>0?THREE.MathUtils.damp(behind.turn,Math.atan2(Math.sin(state.yaw-behind.yaw),Math.cos(state.yaw-behind.yaw))/dt,walks?60:30,dt):0;behind.yaw=state.yaw;
  if(!cut&&dt>0){
    // On the way down to a seat and up again his head follows its recorded path; walking, it stays level.
    const pace=(walks?moved.setY(0):moved).divideScalar(dt),stairs=onStairs(),spot=head.clone();let stopped=!walks||pace.length()<.05;
    for(const t of SOON){
      const turn=(seatTurn?seatTurning(t):0)+(seatTurn?seatTurn.hand:behind.turn)*.5*(1-Math.exp(-t/.5));
      if(!walks)spot.copy(head).addScaledVector(pace,t);
      if(!stopped){
        const next=pace.clone().applyAxisAngle(up,-turn/2).multiplyScalar(t).add(head),point=[next.x,-next.z,state.position[2]];
        if(stairs)next.y+=(point[2]=stairHeight(point[0],point[1],state.position[2]))-state.position[2];
        stopped=blocked(point,metadata.colliders,WALK_RADIUS*.9)||doorsBlock(point);
        if(!stopped)spot.copy(next);
      }
      soon.push({t,turn,head:spot.clone()});
    }
  }
  let share=1;
  if(walks){
    let best=0;
    for(const option of want.focus?[1,.6,.2,-.2,-.6,-1]:[1,.6,.2,-.2]){
      let open=1;
      for(const {t,turn,head:spot} of [{t:0,turn:0,head},soon[3],soon[6]].filter(Boolean)){
        const way=offset(option,t,turn);open=Math.min(open,openBehind(spot,way,meshes,null,CABLE)/way.length());
      }
      if(want.focus){const way=offset(option);way.setLength(way.length()*open);open-=.05*coveredFrom(head.clone().add(way),head.clone().addScaledVector(forward,behind.at.focus),way.length(),meshes);}
      if(Math.abs(option-behind.at.share)<.16)open+=.06;
      if(open>best+.04){best=open;share=option;}
      if(open>.97)break;
    }
  }
  ease("share",share);(behind.head||=new THREE.Vector3()).copy(head);
  if(cut)behind.seen=[];
  const met={},way=offset(behind.at.share),open=openBehind(head,way,meshes,behind.seen,POST,met);
  // hurry: the speed at which it is there in time for what comes next. least: how far in that takes it, and no further.
  // In a seat the camera may come right up to his head, so it goes there step by step as well.
  const close=walks?CLOSE:.12,most=walks?MAX_PULL:SEAT_PULL;let hurry=0,least=Infinity;
  for(const {t,turn,head:spot} of soon){
    const later=offset(eased("share",share,t)[0],t,turn),room=openBehind(spot,later,meshes,behind.seen);
    if(room>later.length()-.001)continue;
    const stop=Math.max(close,room),haste=(behind.far-stop)/t;
    hurry=Math.max(hurry,haste);if(haste>PULL)least=Math.min(least,stop);
  }
  // While he sits and looks one way, nothing swings towards the line.
  let goal=Math.min(open,Math.max(close,roomBeside(head,way,meshes,dt,walks||state.avatarTransition?SLOPE:SLOPE+9*Math.exp(-6*Math.abs(behind.turn)))));
  if(walks&&want.focus){
    const aim=head.clone().addScaledVector(forward,behind.at.focus),line=way.clone().normalize(),at=far=>coveredFrom(head.clone().addScaledVector(line,far),aim,far,meshes);
    let far=goal;while(far>CLOSE&&at(far)>1)far-=.1;
    if(far>CLOSE)goal=far;
  }
  const was=behind.far;
  // It passes slim things, but doesn't stay inside one.
  for(const [from,to] of met.slim)if(goal>from-.1&&goal<to+.1)goal=goal<(from+to)/2||open<to+.1?Math.max(.12,from-.1):to+.1;
  if(cut){behind.far=open;behind.speed=0;}
  else if(dt>0){
    let speed=THREE.MathUtils.clamp(goal<behind.far?(goal-behind.far)*14+Math.min(0,(goal-behind.goal)/dt):(goal-behind.far)*4,-(hurry>0?most:5),2.6);
    if(hurry>PULL)speed=Math.min(speed,-Math.min(hurry,most));
    behind.speed=THREE.MathUtils.damp(behind.speed,speed,speed<0||behind.speed<0?(hurry>PULL?80:30):9,dt);
    const next=behind.far+behind.speed*dt,stop=Math.min(behind.far,goal,least);
    behind.far=Math.max(next,stop);if(next<stop)behind.speed=0;
  }
  // A leaf isn't a wall: the camera may take a few pictures to come through it.
  if(behind.far>open){behind.far=met.leaf&&!cut?Math.min(behind.far,Math.max(open,was-MAX_PULL*dt)):open;behind.speed=Math.min(0,behind.speed);}
  behind.goal=goal;
  if(Math.abs(camera.fov-behind.at.fov)>.02){camera.fov=behind.at.fov;camera.updateProjectionMatrix();}
  camera.position.copy(head).add(way.setLength(behind.far));
  return behind.far;
}
// The front of the picture stands 4 cm before the camera and is up to 12 cm wide. Where the camera looks along a wall, a corner
// of it would cut the wall open and show the next room: the camera then moves off the wall by the few centimetres it needs.
function clearOfWalls(){
  const high=Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*camera.near,wide=high*camera.aspect,to=new THREE.Vector3(),away=new THREE.Vector3();
  for(const [x,y] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
    to.set(x*wide,y*high,-camera.near).applyQuaternion(camera.quaternion);const long=to.length()+.015;
    cast.set(camera.position,to.normalize());const met=solidDistance(0,long,behind.near);
    if(met===Infinity||struck.isInstancedMesh||!struckAt.face)continue;
    away.copy(struckAt.face.normal).transformDirection(struck.matrixWorld);const lean=away.dot(to);if(lean>0)away.negate();
    const step=(long-met)*Math.abs(lean);
    cast.set(camera.position,away);if(solidDistance(.001,step+.03,behind.near)===Infinity)camera.position.addScaledVector(away,step);
  }
}
// From the lobby's camera back to this one: it starts where the other one left the view.
function takeOver(from,forward){
  const level=Math.cos(state.pitch)||1,back=-(from.x*forward.x+from.z*forward.z)/level**2;
  Object.assign(behind.at,{back,side:(from.x*Math.cos(state.yaw)+from.z*Math.sin(state.yaw))/Math.min(1,camera.aspect),up:from.y+back*forward.y,fov:camera.fov,share:1,film:0});
  for(const key in behind.rate)behind.rate[key]=0;
  behind.far=from.length();behind.speed=behind.turn=0;behind.yaw=state.yaw;
}
// The camera slides round the others of the family, or over them, and never through them.
function keepOffPeople(){
  const UP=THREE.Object3D.DEFAULT_UP,out=new THREE.Vector3();
  for(const person of [...family?.people||[],...watchman?.people||[]]){
    if(person===family.current)continue;
    const {size}=person.body.state,at=person.head.matrixWorld.elements,near=.3*size,far=.6*size,place=camera.position;
    out.set(place.x-at[12],Math.max(0,place.y-at[13]),place.z-at[14]);
    const apart=out.length();
    if(apart>=far||place.y<at[13]-1.7*size)continue;
    if(apart<.01)out.copy(UP);else out.divideScalar(apart);
    const step=(near+(far-near)*apart/far)-apart;
    for(const way of [out,UP,out.clone().negate()]){
      const most=way===out||way===UP?step:step+2*apart;
      cast.set(place,way);if(solidDistance(.001,most+.1)<Infinity)continue;
      place.addScaledVector(way,most);break;
    }
  }
}
// The film from a seat: over his outer shoulder, as far back as the wall lets it. The theater lifts any lower view to 2.1 m.
function filmPlace(head,room){
  const {screen,elevation}=theater.layout,inside=(n,a,b)=>THREE.MathUtils.clamp(n,a+.3,b-.3),[west,south,east,north]=room.rect;
  return new THREE.Vector3(inside(head.x+(head.x<screen.x-.05?-1.2:1.2),west,east),elevation+THREE.MathUtils.clamp(head.y-elevation+.85,2.12,2.2),inside(head.z-1.2,-north,-south));
}
// The view from there that holds the whole screen and his head, both in the middle: its turn, and how far it must open.
// In an upright window the screen alone fills the width.
function filmAim(place,head,size,aspect){
  const {screen,elevation}=theater.layout,r=.14*size,points=[];
  for(const x of [-.5,.5])for(const y of [0,1])points.push(v(screen.x+x*(screen.width+.1),screen.y,elevation+screen.bottom-.05+y*(screen.height+.1)));
  if(aspect>=1.2){
    const across=new THREE.Vector3(place.z-head.z,0,head.x-place.x).setLength(r);
    points.push(head.clone().add(across),head.clone().sub(across),head.clone().setY(head.y+r),head.clone().setY(head.y-r));
  }
  for(const point of points)point.sub(place);
  const turn=new THREE.Quaternion(),view=new THREE.Euler(0,0,0,"YXZ"),point=new THREE.Vector3(),middle=points[0].clone().add(points[3]);
  view.y=Math.atan2(-middle.x,-middle.z);let open=0;
  for(let i=0;i<8;i++){
    turn.setFromEuler(view).invert();const low=[9,9],high=[-9,-9];
    for(const p of points){
      point.copy(p).applyQuaternion(turn);const deep=Math.max(.05,-point.z);
      [point.x/deep,point.y/deep].forEach((n,k)=>{low[k]=Math.min(low[k],n);high[k]=Math.max(high[k],n);});
    }
    open=Math.max((high[0]-low[0])/2/aspect,(high[1]-low[1])/2);
    view.y-=(Math.atan(low[0])+Math.atan(high[0]))/2;view.x+=(Math.atan(low[1])+Math.atan(high[1]))/2;
  }
  return {turn:turn.setFromEuler(view),fov:Math.min(88,2*Math.atan(open*1.06)*180/Math.PI)};
}
function updateCamera(dt=1/60){
  state.cameraGround=state.cameraGround==null?state.position[2]:
    THREE.MathUtils.damp(state.cameraGround,state.position[2],14,dt);
  const head=v(state.position[0],state.position[1],state.cameraGround+state.jump.height+(state.sitting?1.3:1.66)*state.size);
  if((state.sitting||state.avatarTransition)&&state.avatar){
    const bone=bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 Head").obj;
    head.copy(bone.getWorldPosition(new THREE.Vector3()));head.y+=.05;
  }
  const eyes=head.clone(),forward=new THREE.Vector3(Math.sin(state.yaw)*Math.cos(state.pitch),-Math.sin(state.pitch),-Math.cos(state.yaw)*Math.cos(state.pitch));
  if(state.mode==="first"){
    if(camera.fov!==55){camera.fov=55;camera.updateProjectionMatrix();}
    behind.head=null;camera.position.copy(head);camera.lookAt(head.clone().add(forward));return;
  }
  const from=behind.head&&behind.head.distanceTo(head)<.8?camera.position.clone().sub(behind.head):null;
  if(core?.thirdPerson(dt,head,from)){(behind.head||=new THREE.Vector3()).copy(head);behind.lobby=true;keepOffPeople();return;}
  if(behind.lobby){behind.lobby=false;if(from)takeOver(from,forward);else behind.head=null;}
  const lying=indian?.recliners.leaned,leaned=lying||seatedGaze?.leaned,shift=lying?indian.recliners.shift:seatedGaze?.shift;
  if(leaned)head.sub(shift);
  const level=metadata?.layout.levels.find(l=>l.id===floorOf(state.position[2]));
  const room=level?.rooms.find(r=>state.position[0]>r.rect[0]&&state.position[0]<r.rect[2]&&state.position[1]>r.rect[1]&&state.position[1]<r.rect[3]);
  const area=room?(room.rect[2]-room.rect[0])*(room.rect[3]-room.rect[1]):100;
  // Between a bed and the window his head leans into the wall while he sits down or gets up. The view stays inside the room.
  if(room&&(state.sitting||state.avatarTransition)){
    const inside=(n,from,to)=>THREE.MathUtils.clamp(n,Math.min(from,to)+.25,Math.max(from,to)-.25);
    head.x=inside(head.x,room.rect[0],room.rect[2]);head.z=inside(head.z,-room.rect[1],-room.rect[3]);
  }
  const stair=onStairs(),kitchen=room?.name==="Kitchen",bathroom=room?.use==="bath";
  const [x,y,z]=state.position,within=r=>r&&x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3];
  const covered=z>=2?(within(metadata.layout.amenities.gazebo.roof_rect)||within(metadata.layout.bbq_roof?.roof)):
    !room&&(metadata?.layout.terrace?.covered_outdoor_pockets||[]).some(pocket=>within(pocket.rect));
  scene.updateMatrixWorld(true);
  // On the street, looking up shows the whole front: a wider view that looks past him. Level again, it is the usual one.
  const upwards=onStreet()?THREE.MathUtils.smoothstep(-state.pitch,.08,.42):0;
  let distance=placeBehind(head,forward,{back:stair?1.5:bathroom?.75:covered?1.4:kitchen?1.65:area<8?1.05:2.65,
    side:stair?-.25:bathroom?.45:covered?-.25:kitchen?.7:-1,
    up:bathroom?.65:stair||covered?0:.25,fov:stair?85:area<15?80:65+10*upwards,
    focus:bathroom&&!state.sitting?.75:8*upwards},dt);
  if(leaned){
    // Where a wall leaves no room behind his seat, the camera moves to his side, or looks over him. It slides there, and is
    // already on its way back when a wall swings towards its side.
    const face=head.clone().add(shift),up=THREE.Object3D.DEFAULT_UP,left=new THREE.Vector3(-Math.cos(state.yaw),0,-Math.sin(state.yaw)),meshes=solidsNear(head,4.4);
    // Beside the way he goes, by angle: each lets him go further by so many metres a radian.
    [[left,.95,.3,[up],SLOPE],[up,.75,.45,[left,left.clone().cross(up)],.6]].forEach(([way,room,share,axes,slope],i)=>{
      const wanted=Math.max(0,leaned*(room-face.distanceTo(camera.position))*1.6),reach=Math.max(wanted,behind.aside[i]);
      const free=(axis,angle)=>{cast.set(camera.position,way.clone().applyAxisAngle(axis,angle));return Math.max(0,solidDistance(.001,reach+.12,meshes)-.12)+slope*Math.abs(angle);};
      const open=reach?free(up,0):0,goal=Math.min(wanted,open,...reach?axes.flatMap(axis=>[-.5,-.33,-.2,-.1,.1,.2,.33,.5].map(angle=>free(axis,angle))):[]),step=behind.aside[i];
      behind.aside[i]=Math.min(open,!from||goal<step?goal:Math.min(THREE.MathUtils.damp(step,goal,6,dt),step+PULL*dt));
      camera.position.addScaledVector(way,behind.aside[i]);head.addScaledVector(way,behind.aside[i]*share);
    });
    distance=face.distanceTo(camera.position);
  }else behind.aside.fill(0);
  keepOffPeople();
  const focus=head.clone().addScaledVector(forward,behind.at.focus);
  camera.lookAt(focus);clearOfWalls();
  // While he looks towards the film the camera shows all of it; when he looks elsewhere it is behind him again.
  const picture=room&&!state.avatarTransition&&theater?.watching,aside=picture?forward.angleTo(picture.clone().sub(eyes)):0;
  const film=picture?1-THREE.MathUtils.smoothstep(aside,.4,1.05):0;
  [behind.at.film,behind.rate.film]=from?eased("film",film,dt):[film,0];
  if(behind.at.film>.001&&room){
    const share=Math.min(1,behind.at.film),place=filmPlace(eyes,room);
    camera.position.lerp(place,share);
    const free=camera.position.clone();keepOffPeople();
    const push=camera.position.clone().sub(free).multiplyScalar(share),aim=filmAim(place.add(push),eyes,state.size,camera.aspect);
    camera.position.copy(free).add(push);camera.quaternion.slerp(aim.turn,share);
    camera.fov=THREE.MathUtils.lerp(behind.at.fov,Math.max(behind.at.fov,aim.fov),share);camera.updateProjectionMatrix();
    distance=eyes.distanceTo(camera.position);
  }
  if(state.avatar)state.avatar.visible=distance>.45;
}
function onStairs(){
  if(core?.onStairs())return true;
  const [x,y]=state.position;
  return x>=8.3&&x<=10.5&&y>=6.8&&y<=10.4;
}
function jumpClearance(){
  scene.updateMatrixWorld(true);
  let clearance=.53;
  for(const [x,y] of [[0,0],[-.2,0],[.2,0],[0,-.2],[0,.2]]){
    cast.set(v(state.position[0]+x,state.position[1]+y,state.position[2]+1.85),new THREE.Vector3(0,1,0));
    clearance=Math.min(clearance,Math.max(0,solidDistance(.001,.7)-.05));
  }
  return clearance;
}
function jump(){
  if(state.sitting||state.jump.active||onStairs()||core?.still())return;
  const clearance=jumpClearance();
  if(clearance<.08){notify("Not enough headroom to jump here.");return;}
  state.jump={height:0,velocity:Math.min(3.2,Math.sqrt(2*9.81*clearance)),active:true};
}
let coverDrawn=0,last=performance.now(),stepClock=0,frames=0,fpsStart=last;
// gait: how fast he goes. He starts and walks at once, but takes a fifth of a second to get into a run and out of it.
let gait=0;
// The keys that are down, also while he sits: "keys" forgets them when he takes a seat.
const held=new Set();
// He walks off when he is up; a walking key that is already held takes effect then.
const rising=()=>state.avatarTransition?.kind==="stand"&&recordedMotion.name!=="idle";
function frame(now){
  requestAnimationFrame(frame);
  const elapsed=(now-last)/1000,dt=Math.min(elapsed,.05);last=now;
  let moving=false,distance=0,direction=new THREE.Vector3(Math.sin(state.yaw),0,-Math.cos(state.yaw));
  if(metadata&&state.entered&&!state.menu){
    const pace=.5+.5*state.size,wayBlocked=p=>doorsBlock(p)||family.blocks(p)||
      Boolean(sweep)&&sweep.doors.some(d=>d.target!==d.progress&&swept(p,d)&&!swept(state.position,d));
    Object.assign(state,heldLook(keys,state.yaw,state.pitch,dt));
    if(state.jump.active)state.jump=jumpStep(state.jump,dt,jumpClearance());
    if(stepAway){
      const previous=state.position;
      distance=stepOut(dt,pace,p=>doorsBlock(p)||family.blocks(p));moving=distance>.0001;
      if(moving)direction.set(state.position[0]-previous[0],0,previous[1]-state.position[1]).normalize();
      if(moving&&(stepClock+=dt)>recordedMotion.stepTime){tone("step");stepClock=0;}
    }
    if(!state.sitting&&!state.seatApproach&&!stepAway&&!rising()){
      const side=(keys.has("KeyD")?1:0)-(keys.has("KeyA")?1:0)+state.touchWalk[0];
      const forward=(keys.has("KeyW")?1:0)-(keys.has("KeyS")?1:0)+state.touchWalk[1];
      const length=Math.hypot(side,forward)||1,fast=runs(keys),wanted=!side&&!forward?0:onStairs()?(fast?STAIR_RUN_SPEED:STAIR_SPEED):fast?RUN_SPEED:WALK_SPEED;
      gait=wanted>gait?Math.min(wanted,Math.max(gait,Math.min(wanted,WALK_SPEED))+9*dt):wanted?Math.max(wanted,gait-14*dt):0;
      const previous=state.position,far=dt*pace*gait/length,parts=Math.max(1,Math.ceil(far*length/.06));
      const delta=[(forward*Math.sin(state.yaw)+side*Math.cos(state.yaw))*far/parts,(forward*Math.cos(state.yaw)-side*Math.sin(state.yaw))*far/parts];
      // Never more than 6 cm at once, so that a slow picture rate takes him neither past a tread nor through anything.
      for(let i=0;i<parts;i++){
        const from=state.position;
        state.position=(from[2]<-10?street?.walk(from,delta):null)||core?.walk(from,delta)||move(from,delta,metadata.colliders,wayBlocked,WALK_RADIUS);
      }
      const level=metadata.layout.levels.find(l=>l.id===floorOf(state.position[2]));
      const tray=level?.furniture.find(f=>f.type==="shower"&&state.position[0]>f.rect[0]&&
        state.position[0]<f.rect[2]&&state.position[1]>f.rect[1]&&state.position[1]<f.rect[3]);
      if(tray)state.position[2]=level.elevation+.06;
      distance=Math.hypot(previous[0]-state.position[0],previous[1]-state.position[1]);
      moving=distance>.0001;
      if(moving)direction.set(state.position[0]-previous[0],0,previous[1]-state.position[1]).normalize();
      if(moving){stepClock+=dt;if(stepClock>recordedMotion.stepTime){
        const ground=core?.surface(state.position)||streetHeard?.surface(state.position)||street?.surface(state.position);
        if(ground)core.sounds.step(ground,{size:state.size,run:distance/dt>1.9});else tone("step");stepClock=0;}}
    }
    if(state.sitting||state.seatApproach||stepAway)gait=0;
    if(state.seatApproach?.stage==="walk"){
      const seat=state.seatApproach.seat,point=seat.standPoint;
      const dx=point[0]-state.position[0],dy=point[1]-state.position[1],remaining=Math.hypot(dx,dy);
      if(remaining<.015){state.position=[...point];state.seatApproach.stage="turn";}
      else{
        const amount=Math.min(remaining,dt*pace*WALK_SPEED),previous=state.position;
        state.position=move(previous,[dx/remaining*amount,dy/remaining*amount],metadata.colliders,doorsBlock,WALK_RADIUS);
        distance=Math.hypot(state.position[0]-previous[0],state.position[1]-previous[1]);moving=distance>.0001;
        if(moving)direction.set(state.position[0]-previous[0],0,previous[1]-state.position[1]).normalize();
        else{state.seatApproach=null;notify("The approach to this seat is blocked.");}
      }
    }
    turnToSeat(dt);
    updateDoors(dt);showStreet();street?.update(dt);core?.update(dt);watchman?.update(dt);
    if(state.seatStandPending&&indian.standsClear()){
      state.seatStandPending=false;sit();
    }
    if(state.switching){if(state.sitting?.swingAnchor)switchTo(state.switching);else state.switching=null;}
    nearest=closest();const seat=nearbySeat();
    const action=nearest?.type==="person"?"E  Switch to "+nearest.person.name:
      family.forbids(nearest)?"Ask a grown-up":
      nearest?.type==="core"?nearest.prompt:nearest?.type==="fire"?"E  Toggle gazebo fire":
      nearest?.type==="water"?"E  "+(nearest.item.on?"Stop ":"Run ")+nearest.item.label:
      nearest?.type==="light"?"E  Turn "+(nearest.item.on?"off ":"on ")+nearest.item.label:
      nearest?.item?.locked?"E  Open the front door":
      nearest&&pendingDoors.has(nearest.item)?"Preparing the room...":
      nearest?"E  "+(nearest.item.kind==="swing"?(nearest.item.target>.5?"Stop ":"Move "):
        nearest.item.verbs?nearest.item.verbs[1-wouldMove(nearest.item)]:
        nearest.item.subtype==="chair"?(wouldMove(nearest.item)?"Pull out ":"Push in "):
        wouldMove(nearest.item)?"Open ":"Close ")+plainName(nearest.item):theater?.prompt||"";
    const prompt=state.seatStandPending?(state.sitting?.carrier?"Moving the chair back...":state.sitting?.recliner?"Bringing the seat upright...":"Stopping the swing before standing..."):
      state.seatApproach?"Approaching the open side · F  Cancel":
      state.avatarTransition?.kind==="stand"?"Standing up...":
      state.sitting?(recordedMotion.name==="sit"?"Sitting down...":"F  Stand up")+[indian.recliners.prompt,action].filter(Boolean).map(text=>" · "+text).join(""):
      [action,seat?"F  Sit on "+seat.name.replace(/^F[1-5] /,"the "):""].filter(Boolean).join(" · ");
    for(const id of ["touch-r","touch-t"])$(id).style.display=indian.recliners.offered?"":"none";
    $("prompt").textContent=prompt;$("prompt").style.display=prompt?"block":"none";
    const current=[...roomModels.values()].find(r=>r.definition.floor===floorOf(state.position[2])
      &&r.definition.room===roomAt(state.position));
    $("place").textContent=core?.label()||street?.label()||floorOf(state.position[2]).replace("F","FLOOR ")+" / "+placeLabel(metadata.layout,roomAt(state.position))+
      (current?.definition.clay?" / clay - lighting unfinished":current&&!current.loaded?" / preview lighting":"");
  }
  if(arriving&&state.ready&&!state.entered){showStreet();street.update(dt);core.update(0);}      // the cover shows the street
  if(moving)lastMovementAt=now;
  // The home's reflections wait while he is on the ground floor; on the way up in the lift there is time enough.
  if(state.ready){refreshNativeAtlasRetention();prewarmDuplexStairs();checkRoomLight(now);refreshBlindLights();if(state.position[2]>-10.5)refreshReflections();prefetchRooms(now);}
  animateAvatar(moving,dt,distance,direction);
  family?.update(dt);
  updateSound();hearStreet();
  if(state.flames)state.flames.material.uniforms.clock.value=now*.001;
  for(const control of controls.filter(c=>c.kind==="water"&&c.on))
    control.object.traverse(obj=>{if(obj.isMesh)obj.material.uniforms.clock.value=now*.001;});
  updateMirrors(dt);
  if(state.ready)updateCamera(dt);theater?.update(dt);glideView(dt);tickOutside(now);neighbourFrame();
  // Behind the cover the canvas is hidden. Drawn at full speed nothing holds it back there, a slower graphics card falls behind, and the
  // first picture after the click has to wait for all the unseen ones. Twice a second is enough to take in what arrives.
  if(state.entered||now-coverDrawn>500){coverDrawn=now;renderer.render(scene,camera);}
  if(state.ready&&!state.menu){state.frameCount++;state.seconds+=elapsed;}
  frames++;
  if(now-fpsStart>1000){state.fps=frames*1000/(now-fpsStart);$("fps").textContent=Math.round(state.fps)+" FPS";frames=0;fpsStart=now;}
}
$("enter").addEventListener("click",()=>{
  state.entered=true;state.enteredAt=performance.now();$("title").hidden=true;$("hud").hidden=false;$("help").hidden=false;$("crosshair").hidden=false;
  $("touch").hidden=!matchMedia("(pointer:coarse)").matches;notify("WASD walks; arrows or drag look. Click for mouse look, Esc releases. Shift or R runs, Space jumps.");
});
$("enter").firstChild.textContent=(arriving?"Arrive from the street":"Start in the duplex")+" ";
$("other-start").textContent=arriving?"Start in the duplex":"Arrive from the street";
$("other-start").onclick=()=>{const other=new URL(location.href);if(arriving)other.searchParams.set("start","home");else other.searchParams.delete("start");location.assign(other);};
$("menu-button").onclick=()=>setMenu(true);$("close-menu").onclick=()=>setMenu(false);
document.addEventListener("keydown",event=>{
  if(state.menu&&["INPUT","SELECT","TEXTAREA"].includes(document.activeElement.tagName)&&!["Tab","Escape"].includes(event.code))return;
  if(["Tab","KeyW","KeyA","KeyS","KeyD","Space","ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Enter"].includes(event.code))event.preventDefault();
  if(!state.entered)return;
  if(event.code==="Tab"&&!event.repeat){setMenu(!state.menu);return;}
  if(event.code==="Escape"){document.exitPointerLock?.();setMenu(false);return;}
  if(state.menu||core?.key(event))return;
  keys.add(event.code);held.add(event.code);
  if(!event.repeat&&["KeyE","Enter"].includes(event.code))interact();
  if(!event.repeat&&event.code==="Space")jump();
  if(!event.repeat&&event.code==="KeyF")sit();
  if(!event.repeat&&event.code==="KeyP")theater?.pause();
  if(!event.repeat&&event.code==="KeyR"&&!["KeyW","KeyA","KeyS","KeyD"].some(key=>held.has(key)))recline();
  if(!event.repeat&&event.code==="KeyT")foldTray();
  if(!event.repeat&&event.code==="KeyV"){state.mode=state.mode==="third"?"first":"third";if(state.mode==="first")state.pitch=firstPersonPitch();$("camera-mode").value=state.mode;}
});
document.addEventListener("keyup",event=>{keys.delete(event.code);held.delete(event.code);});
function releaseScenePointer(event){
  const pointer=drag.get(event.pointerId);
  drag.delete(event.pointerId);
  if(pointer?.walk)state.touchWalk=[0,0];
  return pointer;
}
window.addEventListener("blur",()=>{keys.clear();held.clear();state.touchWalk=[0,0];drag.clear();});
$("scene").addEventListener("pointerdown",event=>{
  if(!state.entered||state.menu||document.pointerLockElement===$("scene"))return;
  const touch=event.pointerType==="touch",walk=touch&&event.clientX<innerWidth*.45;
  if(touch&&[...drag.values()].some(pointer=>pointer.touch&&pointer.walk===walk))return;
  drag.set(event.pointerId,{x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,
    moved:0,touch,walk});
  $("scene").setPointerCapture(event.pointerId);
});
$("scene").addEventListener("pointermove",event=>{
  if(document.pointerLockElement===$("scene")){
    Object.assign(state,lookDelta(state.yaw,state.pitch,event.movementX*.003*state.mouseSpeed,event.movementY*.003*state.mouseSpeed));return;
  }
  const pointer=drag.get(event.pointerId);
  if(!pointer||state.menu)return;
  pointer.moved+=Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y);
  if(pointer.walk){
    state.touchWalk=[THREE.MathUtils.clamp((event.clientX-pointer.startX)/60,-1,1),
      THREE.MathUtils.clamp((pointer.startY-event.clientY)/60,-1,1)];
  }else Object.assign(state,lookDelta(state.yaw,state.pitch,(event.clientX-pointer.x)*.003*state.mouseSpeed,
    (event.clientY-pointer.y)*.003*state.mouseSpeed));
  pointer.x=event.clientX;pointer.y=event.clientY;
});
$("scene").addEventListener("pointerup",async event=>{
  const pointer=releaseScenePointer(event),click=pointer&&!pointer.touch&&pointer.moved<4;
  if(click){
    if(!$("scene").requestPointerLock){notify("Mouse look is unavailable; use arrows or hold and drag.");return;}
    try{await $("scene").requestPointerLock();notify("Move the mouse to look. Esc releases; Tab opens the menu.");}
    catch(error){notify("Mouse look was not granted; use arrows or hold and drag.");console.warn("Pointer lock unavailable:",error.message);}
  }
});
$("scene").addEventListener("pointercancel",releaseScenePointer);
$("scene").addEventListener("lostpointercapture",releaseScenePointer);
document.addEventListener("pointerlockchange",()=>{drag.clear();state.touchWalk=[0,0];keys.clear();});
$("go-to").onchange=async event=>{
  const place=places[Number(event.target.value)];if(event.target.value===""||!place)return;
  try{await withNeighbourCover(place,()=>moveOnFloor(floorOf(place.position[2]),current=>goToPlace(place,current)));}
  catch(error){console.error("Floor navigation failed",error);notify("This home could not load. Use Go to to retry. "+error.message,15000);}
};
// A door, drawer or chair left open can stand where he would arrive. Then he arrives at the nearest free spot of the same room.
function arrivalSpot(p){
  if(!doorItems.some(d=>interactionCollision(p,d,d.progress,WALK_RADIUS)))return [...p];
  for(let far=.1;far<1.6;far+=.1)for(let i=0;i<24;i++){
    const angle=i*Math.PI/12,q=[p[0]+far*Math.cos(angle),p[1]+far*Math.sin(angle),p[2]];
    if(roomAt(q)===roomAt(p)&&!blocked(q,metadata.colliders,WALK_RADIUS)&&!doorsBlock(q))return q;
  }
  return [...p];
}
async function goToPlace(place,stillCurrent){
  const floor=floorOf(place.position[2]);
  const definition=metadata.pack_manifest.find(p=>p.floor===floor&&p.room===(place.roomKey||place.label.split(" / ")[1]))||
    metadata.pack_manifest.find(p=>p.id==="terrace");
  if(place.core||place.street){
    try{if(!core.ready||place.street&&!street.ready)notify("Preparing the "+(place.street?"street...":"lobby..."));await core.load();if(place.street||place.position[2]<-10.5){await loadStreet();await street.wake();}}
    catch(error){notify("The lobby could not load: "+error.message,60000);console.error(error);return;}
  }else try{
    if(!state.homeOpen){notify("Your home is still being prepared. One moment...",60000);await homeOpened;}
    const needed=definition&&!definition.clay?[definition]:[];
    if(place.label==="Terrace / BBQ"&&metadata.layout.bbq_roof){
      const shell=metadata.pack_manifest.find(pack=>pack.id==="F5-shell");
      if(shell&&!shell.clay)needed.push(shell);
    }
    const missing=needed.filter(pack=>!roomModels.get(pack.id).loaded||!roomModels.get(pack.id).presented);
    if(missing.length){
      notify("Preparing this room's lighting...");
      await prepareRooms(missing);
    }
  }catch(error){notify("Room lighting could not load: "+error.message,60000);console.error(error);return;}
  if(!stillCurrent())return;
  standingTurns.delete(state.avatar);
  state.position=arrivalSpot(place.position);state.sitting=null;state.seatApproach=null;state.avatarTransition=null;state.seatStandPending=false;
  recordedMotion.wasSeated=false;recordedMotion.wasMoving=false;recordedMotion.transition=null;recordedMotion.play("idle",.15);
  state.jump={height:0,velocity:0,active:false};state.pitch=state.mode==="first"?firstPersonPitch():place.pitch??.12;
  for(const leg of legs){leg.anchor=null;leg.lastTarget=null;leg.plantedRotation=null;}
  state.avatarGround=null;
  state.cameraGround=null;
  state.switching=null;family.clearSpot(state.position);
  state.yaw=place.yaw??state.yaw;state.avatarYaw=state.yaw;setMenu(false);notify(place.label);
  if(place.label==="F4 / Kitchen"){
    state.position=arrivalSpot([12.9,2.25,0]);state.yaw=Math.PI/6;state.avatarYaw=state.yaw;state.pitch=0;
  }
}
document.querySelectorAll("[data-preset]").forEach(button=>button.onclick=()=>{state.preset=button.dataset.preset;blendLights();});
$("fire").onchange=event=>{state.fire=event.target.checked;blendLights();};
$("camera-mode").onchange=event=>{state.mode=event.target.value;if(state.mode==="first")state.pitch=firstPersonPitch();};
$("mouse-speed").oninput=event=>state.mouseSpeed=Number(event.target.value);
$("sound").onchange=event=>{state.sound=event.target.checked;event.target.blur();if(state.sound)tone("door");};
$("photo").onclick=()=>{
  renderer.render(scene,camera);
  const link=document.createElement("a");link.href=renderer.domElement.toDataURL("image/png");link.download="RT-Nagar-duplex.png";link.click();
};
document.querySelectorAll("[data-key]").forEach(button=>{
  button.onpointerdown=event=>{event.preventDefault();keys.add(button.dataset.key);button.setPointerCapture(event.pointerId);};
  button.onpointerup=()=>keys.delete(button.dataset.key);button.onpointercancel=button.onpointerup;
});
$("touch-e").onclick=interact;$("touch-f").onclick=sit;$("touch-p").onclick=()=>theater?.pause();
$("touch-r").onclick=recline;$("touch-t").onclick=foldTray;
window.addEventListener("resize",()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
window.duplex={
  get status(){return {ready:state.ready,position:[...state.position],place:placeLabel(metadata?.layout,roomAt(state.position)),
    mode:state.mode,yaw:state.yaw,avatarYaw:state.avatarYaw,pitch:state.pitch,preset:state.preset,fire:state.fire,sitting:state.sitting?.name||null,
    seatApproach:state.seatApproach?.stage||null,seat:state.sitting?{id:state.sitting.id,rect:state.sitting.rect,front:state.sitting.front,standPoint:state.sitting.standPoint,height:state.sitting.height}:null,fps:state.fps,
    averageFps:state.seconds?state.frameCount/state.seconds:0,loadMs:state.loadMs,entryBytes:state.entryBytes,
    family:family?.status,familyDetail:[...familyDetails].map(([person,detail])=>({person,status:detail.status,result:detail.result,error:detail.error})),
    theater:theater?.status,core:core?.status,street:street?.status,typical:typical?.runtime.status,neighbours:neighbourViews.status,arriving,homeOpen:state.homeOpen,homeLoaded:Boolean(state.homeLoaded),jump:{...state.jump},motion:recordedMotion?.status,visitorScale:state.visitorScale,
    resourceBytes:performance.getEntriesByType("resource").reduce((s,r)=>s+r.encodedBodySize,0),
    drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
    dynamicLights:sceneLightCount(),lightingPacks:packs.map(p=>({id:p.name,width:p.target.width,height:p.target.height,preview:p.preview,hdr:p.target.texture.type===THREE.HalfFloatType})),
    mirrors:mirrorChecks.map(check=>({...check})),
    wallArt:wallArtChecks.map(check=>({...check})),
    controls:controls.map(c=>({id:c.id||c.kind,kind:c.kind,on:c.on,position:c.position})),
    avatarFeet:legs.map(l=>({stance:l.stance,contactError:l.contactError,reachError:l.reachError,position:l.ankle.getWorldPosition(new THREE.Vector3()).toArray()})),
    doors:doorItems.map(d=>{const aim=interactionAim(d);return {
      id:d.id,pair:d.pair,progress:d.progress,locked:d.locked,aim:[aim.x,-aim.z,aim.y]};})};},
  move(delta){state.position=move(state.position,delta,metadata.colliders,doorsBlock,WALK_RADIUS);return [...state.position];},
  measureBody(){
    state.avatar.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(state.avatar,true).getSize(new THREE.Vector3()).toArray();
  },
  measureFootwear(){
    const bounds=new THREE.Box3();state.avatar.updateMatrixWorld(true);
    const point=new THREE.Vector3();
    for(const {mesh,vertices} of footwearMeshes)for(const index of vertices){
      point.fromBufferAttribute(mesh.geometry.attributes.position,index);
      mesh.applyBoneTransform(index,point).applyMatrix4(mesh.matrixWorld);
      bounds.expandByPoint(point);
    }
    if(bounds.isEmpty())throw Error("The visitor's footwear was not found");
    return {minimum:bounds.min.toArray(),maximum:bounds.max.toArray(),floor:state.position[2]};
  },
};
requestAnimationFrame(frame);
load();

const moveOnFloor=createFloorMoves(()=>typical?.runtime);
const convertedTypicalRoots=new WeakSet();
function convertTypicalMoving(root){
  if(convertedTypicalRoots.has(root))return;
  basic(root);convertedTypicalRoots.add(root);
}
async function warmTypicalSolids(meshes){
  let started=performance.now();
  for(const mesh of meshes){
    indexSolids(1,[mesh]);
    if(performance.now()-started>4){await nextFrame();started=performance.now();}
  }
}
function cancelTypicalRoomJobs(ids){
  if(reflectionJob&&ids.has(reflectionJob.room.definition.id)){
    reflectionJob.cube.dispose();reflectionJob=null;
  }
  for(const id of ids){
    urgentRooms.delete(id);roomPrefetchFailures.delete(id);roomPrefetching.delete(id);
  }
  currentEnvironment=null;environmentRevision++;streetSeen=null;
}
function typicalTextureURL(name){
  const own="./typical/indian-pack/textures/"+name;
  return releaseAssetURL(Object.hasOwn(RELEASE_ASSET_HASHES,own.slice(2))?own:"./indian-pack/textures/"+name);
}
function typicalPack(floor,accents,withTypicalAppearance){
  const manager=new THREE.LoadingManager(),base=new URL("./typical/indian-pack/textures/",document.baseURI);
  manager.setURLModifier(url=>{
    const resolved=new URL(url,document.baseURI);
    if(resolved.origin===base.origin&&resolved.pathname.startsWith(base.pathname))
      return typicalTextureURL(resolved.pathname.slice(base.pathname.length));
    return url;
  });
  const pack=new IndianPack({THREE,GLTFLoader,dracoLoader:draco,base:"./typical/indian-pack/",manager});
  pack.textures=sharedTextures.scope(uri=>{
    if(uri.startsWith("typical-rug:"))return canonicalTextureURL(typicalTextureURL(uri.slice("typical-rug:".length)),"./");
    const resolved=new URL(uri,new URL("./typical/indian-pack/rooms/",document.baseURI));
    if(resolved.pathname.startsWith(base.pathname))
      return canonicalTextureURL(typicalTextureURL(resolved.pathname.slice(base.pathname.length)),"./");
    return canonicalTextureURL(resolved.href,"./");
  });
  const load=pack.loader.loadAsync.bind(pack.loader);
  pack.loader.loadAsync=(url,...options)=>load(releaseAssetURL(url.replace(/^\.\/indian-pack\//,"./typical/indian-pack/")),...options);
  return withTypicalAppearance(pack,floor,{THREE,accents,textureURL:typicalTextureURL});
}
let typicalServicesLoading;
function installTypicalServices(){
  if(metadata.typical_homes!==true||typical)return Promise.resolve();
  typicalServicesLoading??=prepareTypicalServices().catch(error=>{
    typicalServicesLoading=null;throw error;
  });
  return typicalServicesLoading;
}
async function prepareTypicalServices(){
  const [{createTypicalFloorServices},{measureHomeResident},{withTypicalAppearance}]=await Promise.all([
    import("./stage3/typical-floor-services.mjs"),
    import("./stage3/resident-resources.mjs"),
    import("./stage3/appearance.mjs"),
  ]);
  const response=await fetch(releaseAssetURL("./assets/typical-accents.json"));
  if(!response.ok)throw Error("Typical floor colours could not load: HTTP "+response.status);
  const accents=await response.json();
  typical=await createTypicalFloorServices({THREE,metadata,scene,core,culling:roomCulling,
    indian,peopleField,doorItems,controls,solidMeshes,cameraBounds,interactionWalls,
    roomModels,packs,bakedAccessoryProbes,mirrorChecks,roomShades,pairLeaves,
    loadRooms:prepareRooms,convertMoving:convertTypicalMoving,
    async warmMoving(root,definitions){
      await warmRoomTextures(root,definitions[0]);
      await warmShaders(root);
    },
    warmSolids:warmTypicalSolids,syncInteractions:()=>updateDoors(0),
    relight:ids=>{blendLights(ids);currentEnvironment=null;streetSeen=null;},
    cancelRoomJobs:cancelTypicalRoomJobs,measureResident:measureHomeResident,
    createPack:floor=>typicalPack(floor,accents,withTypicalAppearance),
    async loadMoving(scope,floor){
      const [moving,pictures]=await Promise.all([
        scope.load(releaseAssetURL("./indian-pack/rooms/T-indian-moving.glb")),
        scope.load(releaseAssetURL("./indian-pack/rooms/T-pictures-"+floor.slice(1)+".glb")),
      ]);
      moving.scene.add(pictures.scene);return moving;
    },
    // Per streamed home: decoded CPU resources, estimated GPU storage and reflection reserve.
    // This is not a physical VRAM limit or a network/package byte limit.
    maxResidentBytes:1_003_714_560,
    onBudgetWarning(error,context){
      console.warn("Typical home resident target",context,error);
      if(!context.transientOverlap)notify("Using smaller lightmaps to keep this home open.",10000);
    },
    onError(error,context){
      console.error("Typical home preparation failed",context,error);
      if(!context.obsolete)notify("This home could not load. Press E or use Go to to retry. "+error.message,15000);
    },assetURL:releaseAssetURL,
  });
  homes=typical.homes;peopleField=typical.people;
  for(const floor of ["F1","F2","F3"])for(const place of homes.home(floor).places){
    const option=document.createElement("option");option.value=places.length;
    option.textContent=place.label;places.push(place);$("go-to").append(option);
  }
}

function createAtlasBlend(encoded,ranges,definition,preview){
  const uniforms={ranges:{value:ranges},dayCeiling:{value:0},lampCeiling:{value:0}};
  encoded.forEach((t,i)=>{uniforms["t"+i]={value:t};uniforms["c"+i]={value:new THREE.Color()};});
  const door=preview?null:definition.doorway;
  if(door){
    Object.assign(uniforms,{doorRect:{value:new THREE.Vector4(...door.rect)},doorAcross:{value:new THREE.Vector3(...door.across)},
      doorFrom:{value:new THREE.Vector2(...door.from)},doorCeiling:{value:0},doorLampCeiling:{value:0}});
    for(let i=0;i<4;i++)uniforms["d"+i]={value:new THREE.Color()};
  }
  return new THREE.ShaderMaterial({uniforms,
    vertexShader:"varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader:`varying vec2 uv0;
      uniform sampler2D t0,t1,t2,t3;uniform vec3 c0,c1,c2,c3;uniform float ranges[4];uniform float dayCeiling,lampCeiling;
      ${DAYLIGHT_GLSL}
      vec3 hdr(sampler2D tex,vec2 at,float range){vec4 c=texture2D(tex,at);return c.rgb*c.a*range;}
      vec3 lit(vec2 at,vec3 w0,vec3 w1,vec3 w2,vec3 w3,float ceiling,float lamps){return compressedDaylight(hdr(t0,at,ranges[0])*w0,ceiling)
        +compressedDaylight(hdr(t1,at,ranges[1])*w1+hdr(t2,at,ranges[2])*w2,lamps)+hdr(t3,at,ranges[3])*w3;}
      ${door?"uniform vec4 doorRect;uniform vec3 doorAcross;uniform vec2 doorFrom;uniform float doorCeiling,doorLampCeiling;uniform vec3 d0,d1,d2,d3;":""}
      void main(){vec3 light=lit(uv0,c0,c1,c2,c3,dayCeiling,lampCeiling);
        ${door?`if(all(greaterThan(uv0,doorRect.xy))&&all(lessThan(uv0,doorRect.zw))){
          float across=dot(doorAcross,vec3(uv0,1.));vec2 along=doorAcross.xy/dot(doorAcross.xy,doorAcross.xy);
          light=mix(lit(uv0+along*(min(across,doorFrom.x)-across),d0,d1,d2,d3,doorCeiling,doorLampCeiling),
            lit(uv0+along*(doorFrom.y-across),c0,c1,c2,c3,dayCeiling,lampCeiling),smoothstep(.6,1.,across));
        }`:""}
        gl_FragColor=vec4(light,1.);}`});
}

const NEIGHBOUR_BUNDLE_REVISION="a005e368c9ca37f7cfe674f0e930213be939cbb7e24fdea1f05e0aafe0702c63";

const neighbourViews=createNeighbourStreaming({
  async prepareOutside(){
    createNeighbours??=(await import("./neighbours.mjs")).createNeighbours;
    await backdrop();
    const deadline=performance.now()+60000;
    for(;;){
      let houses=0,solid=false,leaves=false;
      outside?.group.traverse(object=>{
        if(/^outside_house_[SNEF]$/.test(object.name.replaceAll(" ","_")))houses++;
        if(object.material?.name==="outside solid")solid=true;
        if(object.material?.name==="outside leaves")leaves=true;
      });
      if(houses===4&&solid&&leaves)return;
      if(performance.now()>deadline)throw Error("The outside houses did not become ready for the neighbouring homes");
      await nextFrame();
    }
  },
  create:()=>createNeighbours({THREE,loader,renderer,scene,state,outside:()=>outside,
    base:"./assets/neighbours/",version:NEIGHBOUR_BUNDLE_REVISION}),
  async warm(group){
    const parent=group.parent;
    group.removeFromParent();group.visible=true;
    try{
      const maps=new Set();
      group.traverse(object=>{
        if(!object.isMesh)return;
        for(const material of materialList(object.material))
          for(const uniform of Object.values(material.uniforms||{}))
            if(uniform.value?.isTexture)maps.add(uniform.value);
      });
      for(const map of maps){await backgroundLoadBudget();await uploadTexture(map);}
      await warmShaders(group);
    }finally{group.visible=false;parent?.add(group);}
  },
  onError(error,context){
    console.error("Neighbour home preparation failed",context,error);
    if(context.recoveryExhausted)notify("The neighbouring homes could not load; the previous outside view stays. Use Go to to try again.",15000);
  },
});
let neighbourShown=false,neighbourMove=0,neighbourCover=null,neighbourCovered=false;
function neighbourRevision(){
  const shown=neighbourViews.status.shown;
  if(shown===neighbourShown)return;
  neighbourShown=shown;environmentRevision++;currentEnvironment=null;
}
function neighbourFrame(){
  if(!state.ready||neighbourCovered)return;
  neighbourViews.update({position:state.position,cameraPlan:[camera.position.x,-camera.position.z],
    ride:core?.ride,floor:floorOf(state.position[2]),preset:state.preset});
  neighbourRevision();
}
function coverNeighbourMove(label){
  if(!neighbourCover){
    neighbourCover=document.createElement("div");
    neighbourCover.setAttribute("role","status");neighbourCover.setAttribute("aria-live","polite");
    Object.assign(neighbourCover.style,{position:"fixed",inset:"0",zIndex:"10000",background:"#101a22",
      color:"#f2eee5",display:"grid",placeItems:"center",font:"1rem system-ui",padding:"2rem",textAlign:"center"});
    document.body.append(neighbourCover);
  }
  neighbourCovered=true;neighbourCover.hidden=false;neighbourCover.style.display="grid";
  neighbourCover.textContent="Preparing "+label+"...";
  keys.clear();state.touchWalk=[0,0];document.exitPointerLock?.();
}
document.addEventListener("keydown",event=>{
  if(neighbourCovered){event.preventDefault();event.stopImmediatePropagation();}
},true);
async function withNeighbourCover(place,move){
  const ticket=++neighbourMove,floor=floorOf(place.position[2]);
  void neighbourViews.request(floor);
  coverNeighbourMove(place.label);nativeCoverFloor=floor;refreshNativeAtlasRetention();
  await nextFrame();
  try{
    await move();
    if(ticket!==neighbourMove)return;
    const duplexReady=floorOf(state.position[2])==="F4"?await awaitDuplexLighting():true;
    if(ticket!==neighbourMove)return;
    neighbourViews.covered(floorOf(state.position[2]));neighbourRevision();
    const room=environmentFor(...state.position),deadline=performance.now()+10000;
    while(duplexReady&&room?.loaded&&state.position[2]>-10.5&&room.environmentPreset!==environmentKey(room)){
      if(ticket!==neighbourMove)return;
      if(performance.now()>deadline)throw Error("The destination reflection did not become ready");
      await nextFrame();
    }
    await nextFrame();
  }finally{
    if(ticket===neighbourMove){
      neighbourCovered=false;nativeCoverFloor=null;refreshNativeAtlasRetention();neighbourCover.hidden=true;neighbourCover.style.display="none";
    }
  }
}


function parkNativeAtlasSource(texture){
  if(texture.image&&uploadedTextures.has(texture)){
    texture.userData.residentWidth=texture.image.width;
    texture.userData.residentHeight=texture.image.height;
    texture.image.close();texture.image=null;
  }
}
let nativeAtlasSources,nativeAtlasSourceLoading;
function loadNativeAtlasSources(){
  return nativeAtlasSourceLoading??=import("./finished/atlas-sources.mjs").then(({createAtlasSources})=>{
    nativeAtlasSources=createAtlasSources({
      park:parkNativeAtlasSource,
      dispose:texture=>{texture.image?.close?.();texture.dispose();},
    });
    nativeAtlasSources.retain(retainedNativeRooms);return nativeAtlasSources;
  }).catch(error=>{nativeAtlasSourceLoading=null;throw error;});
}

const nativeOpenZones=new Set(["F4-Living","F4-Dining","F4-Kitchen","F4-Landing","F4-Hall","F4-Open-lounge","F4-shell"]);
const nativeOpenLighting=createAtlasBatch();
let nativeOpenPins=0,nativeOpenRequest=null,nativeStairApproach=false,nativeCoverFloor=null,nativeLiftPreparations=0;
function approachingDuplexStairs(){
  return state.position[2]>=-3.1&&state.position[2]<0&&Boolean(core?.onStairs());
}
function prewarmDuplexStairs(){
  const approach=state.entered&&state.homeOpen&&approachingDuplexStairs();
  if(approach&&!nativeStairApproach)void prepareDuplexLighting().catch(error=>{
    if(!pageLifecycle.leaving)console.error("Duplex stair arrival lighting could not prepare",error);
  });
  nativeStairApproach=approach;
}
function updateNativeOpenLighting(){
  const entries=[...nativeOpenZones].map(id=>packs.find(pack=>pack.name===id&&pack.active&&pack.streamed)).filter(Boolean)
    .map(pack=>{
      const definition=roomModels.get(pack.name).definition,front=pack.blend.uniforms.doorRect?doorwayRoom(definition):null;
      return {atlas:pack.streamed,value:atlasSettings(definition,pack,front)};
    });
  if(!entries.length)return Promise.resolve(false);
  const job=nativeOpenLighting.update(entries);
  if(nativeOpenRequest!==job){
    nativeOpenRequest=job;
    job.then(()=>{if(nativeOpenRequest===job)nativeOpenRequest=null;},error=>{
      if(nativeOpenRequest===job)nativeOpenRequest=null;
      if(!pageLifecycle.leaving&&!nativeLiftPreparations){
        console.error("Connected duplex lighting update failed",error);
        notify("Lighting could not change. Choose the light setting again to retry. "+error.message,15000);
      }
    });
  }
  return job;
}
async function prepareDuplexLighting(lift=false){
  nativeOpenPins++;if(lift)nativeLiftPreparations++;refreshNativeAtlasRetention();
  try{
    await homeOpened;
    const definitions=[...nativeOpenZones].map(id=>metadata.pack_manifest.find(definition=>definition.id===id));
    if(definitions.some(definition=>!definition))throw Error("The duplex open-zone manifest is incomplete");
    await prepareRooms(definitions);
    while(!nativeOpenLighting.ready)if(!await updateNativeOpenLighting())
      throw Error("The duplex lighting preparation was cancelled");
    return true;
  }finally{nativeOpenPins--;if(lift)nativeLiftPreparations--;refreshNativeAtlasRetention();}
}
async function awaitDuplexLighting(arrive=null){
  if(arrive&&!nativeOpenLighting.ready)notify("Preparing the next person's lighting...",1000);
  const ready=prepareDuplexLighting().catch(error=>{
    if(!pageLifecycle.leaving){
      console.error("Duplex arrival lighting could not prepare",error);
      notify("Lighting could not finish; the previous lighting stays. Choose the light setting again to retry. "+error.message,15000);
    }
    return false;
  });
  let timer;
  try{
    const prepared=await Promise.race([ready,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),800);})]);
    if(arrive)arrive();
    return prepared;
  }finally{clearTimeout(timer);}
}

let nativeRetentionKey,retainedNativeRooms=new Set();
function refreshNativeAtlasRetention(){
  const floor=floorOf(state.position[2]),room=roomAt(state.position),ride=core?.ride;
  const open=nativeOpenPins>0||(!neighbourCovered||nativeCoverFloor==="F4")&&
    (floor==="F4"||approachingDuplexStairs()||Boolean(ride?.inside&&ride.moving&&(ride.to==="4"||ride.next==="4")));
  const key=floor+"/"+room+"/"+open;
  if(key===nativeRetentionKey)return;
  nativeRetentionKey=key;
  const definitions=metadata.pack_manifest.filter(definition=>!definition.template_id&&definition.floor===floor);
  const here=definitions.find(definition=>definition.room===room&&!definition.id.endsWith("shell"));
  const previous=retainedNativeRooms;
  retainedNativeRooms=new Set(here?definitions.filter(definition=>{
    const a=here.rect,b=definition.rect;
    return Math.max(a[0]-b[2],b[0]-a[2],0)<=.3&&Math.max(a[1]-b[3],b[1]-a[3],0)<=.3;
  }).map(definition=>definition.id):[]);
  if(open)for(const id of nativeOpenZones)retainedNativeRooms.add(id);
  else nativeOpenLighting.cancel();
  nativeAtlasSources?.retain(retainedNativeRooms);
  const refresh=new Set();
  for(const pack of packs)if(pack.sourceScope&&retainedNativeRooms.has(pack.name)&&!previous.has(pack.name)){
    pack.sourceEpoch=(pack.sourceEpoch||0)+1;refresh.add(pack.name);
  }
  if(refresh.size)blendLights(refresh);
}
// Safety net: every finished light picture on his floor is read back in a few lines, his own room first and again whenever he enters it.
// One that holds nothing is loaded and blended once more, so no room can stay black.
let lightCheck=null,lightCheckedAt=0,lightRoom=null;
async function holdsLight(target){
  const width=target.width,height=4,data=new Uint16Array(width*height*4),gl=renderer.getContext();
  for(const part of [.5,.25,.75,.1,.9]){
    const reading=renderer.readRenderTargetPixelsAsync(target,0,Math.floor((target.height-height)*part),width,height,data);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER,null);      // three keeps it bound while it waits; nobody else could read meanwhile
    if(!await reading)return true;                 // already taken down
    for(let i=0;i<data.length;i++)if(i%4<3){const value=data[i]&0x7fff;if(value>168&&value<0x7c00)return true;}      // over .00001 and finite
  }
  return false;
}
function checkRoomLight(now){
  if(lightCheck||now-lightCheckedAt<250)return;
  lightCheckedAt=now;
  const due=packs.filter(pack=>pack.streamed).map(pack=>({pack,near:atlasPriority(roomModels.get(pack.name).definition)}));
  const here=due.find(item=>item.near===2)?.pack||null;
  if(here!==lightRoom){
    lightRoom=here;
    if(here){here.checkedLight=null;if(!here.streamed.ready&&!here.streamed.pending)blendLights(new Set([here.name]));}
  }
  const next=due.filter(item=>item.near&&item.pack.streamed.ready&&item.pack.checkedLight!==item.pack.streamed.revision)
    .sort((a,b)=>b.near-a.near)[0]?.pack;
  if(!next)return;
  const revision=next.streamed.revision;
  lightCheck=holdsLight(next.target).then(lit=>{
    if(!packs.includes(next)||next.streamed.revision!==revision)return;
    next.checkedLight=revision;
    if(lit){next.darkRetries=0;return;}
    if((next.darkRetries||0)>=3)return;
    next.darkRetries=(next.darkRetries||0)+1;
    console.warn("Room light was empty and is loaded again",next.name);
    if(next.sourceScope){
      nativeAtlasSources.retain(new Set([...retainedNativeRooms].filter(room=>room!==next.name)));
      nativeAtlasSources.retain(retainedNativeRooms);
    }
    next.sourceEpoch=(next.sourceEpoch||0)+1;blendLights(new Set([next.name]));
  }).catch(error=>console.error("Room light check failed",next.name,error)).finally(()=>{lightCheck=null;});
}
async function performNativeTransientPack(definition,preview=false,entry=false){
  const own=roomModels.get(definition.id),size=preview?(entry?512:128):definition.resolution;
  const cache=await loadNativeAtlasSources(),sources=cache.scope(definition.id);
  const black=blackAtlas(),ranges=atlasGroups.map(group=>{
    const range=definition.ranges?.[group]??(definition.encoding==="RGBM32"?32:null);
    if(!Number.isFinite(range)||range<32)throw Error("Missing HDR range: "+definition.id+"/"+group);
    return range;
  });
  let target,blend,pack;
  try{
    await uploadTexture(black);
    target=new THREE.WebGLRenderTarget(size,size,{depthBuffer:false,type:THREE.HalfFloatType});
    target.texture.channel=1;
    blend=createAtlasBlend([black,black,black,black],ranges,definition,preview);
    pack={name:definition.id,target,blend,encoded:[],preview,sourceScope:sources,sourceEpoch:0,active:false,
      disabled:controls.find(control=>control.kind==="light"&&control.room===definition.id)?.on===false};
    pack.streamed=createTransientAtlas({
      zeroGroups:[],queue:transientAtlasQueue,priority:()=>atlasPriority(definition),
      load:group=>sources.load(group,async()=>{
        const url=releaseAssetURL("./assets/"+(preview?"previews/":"")+definition.id+"-"+group+(entry?"-entry":"")+".png");
        const texture=await retryRoomAsset(()=>loadLightmap(url),url);
        if(texture.image.width!==size||texture.image.height!==size){
          texture.image.close();texture.dispose();throw Error("Native lightmap dimensions changed: "+url);
        }
        texture.minFilter=THREE.NearestFilter;texture.magFilter=THREE.NearestFilter;
        texture.generateMipmaps=false;return texture;
      }),
      upload:async texture=>{await uploadTexture(texture);parkNativeAtlasSource(texture);},
      render(textures,settings){
        const u=blend.uniforms,previous=renderer.getRenderTarget();
        const face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
        try{
          for(const [index,group] of atlasGroups.entries()){
            u["t"+index].value=textures.get(group)||black;
            u["c"+index].value.fromArray(settings.weights[index]);
            if(u.doorRect)u["d"+index].value.fromArray(settings.frontWeights[index]);
          }
          u.dayCeiling.value=settings.dayCeiling;u.lampCeiling.value=settings.lampCeiling;
          if(u.doorRect){u.doorCeiling.value=settings.frontCeiling;u.doorLampCeiling.value=settings.frontLampCeiling;}
          indianMaterials.setWeights(pack.name,[0,1,2,3].map(index=>u["c"+index].value),settings.dayCeiling);
          atlasQuad.material=blend;renderer.setRenderTarget(target);renderer.render(atlasScene,atlasCamera);
          updateFixtureGlows(pack);
          const lighting=JSON.stringify([settings.weights,settings.frontWeights,settings.dayCeiling,settings.frontCeiling,settings.lampCeiling,settings.frontLampCeiling]);
          pack.lightingChanged=lighting!==pack.lightingKey;pack.lightingKey=lighting;
        }finally{
          renderer.setRenderTarget(previous,face,mip);
          for(let index=0;index<4;index++)u["t"+index].value=black;
        }
      },
      release:texture=>sources.release(texture),
      onCommit(){
        if(pack.active&&pack.lightingChanged){
          environmentRevision++;own.environmentPreset=null;blendLights(new Set([definition.id]));
        }
      },
    });
    await pack.streamed.update(atlasSettings(definition,pack,blend.uniforms.doorRect?doorwayRoom(definition):null));
    if(state.ready)await warmShaders(own.model,target.texture);
  }catch(error){
    const errors=[error];
    for(const release of [()=>pack?.streamed.dispose(),()=>sources.dispose(),()=>target?.dispose(),()=>blend?.dispose()])
      try{release();}catch(failure){errors.push(failure);}
    throw new AggregateError(errors,"Native atlas preparation failed: "+definition.id);
  }
  own.model.traverse(object=>{
    if(!object.isMesh)return;
    for(const material of materialList(object.material)){
      if(material.userData.unbakedAccessory)continue;
      material.lightMap=target.texture;material.lightMapIntensity=Math.PI;material.needsUpdate=true;
    }
  });
  const previous=packs.findIndex(item=>item.name===definition.id);
  if(previous>=0){
    const old=packs[previous];old.active=false;old.streamed?.dispose();old.sourceScope?.dispose();
    old.target.dispose();disposeLightmaps(old.encoded);old.blend.dispose();packs.splice(previous,1);
  }
  packs.push(pack);pack.active=true;
  if(!preview)own.loaded=true;
  else{own.model.visible=true;own.presented=!definition.indian||Boolean(own.furniture);}
  blendLights(new Set([definition.id]));
}
