# Picture validation labels

Hand labels for the TOEIC picture validator. Each candidate is a preview the validator would see (eligible licence, size and host). Accept means the picture shows the scene setting and main activity, is a real photograph with no prominent logo, readable text, collage or illustration, and at least one key word is clearly visible. Uncertain cases are rejected, because a wrong picture is worse than the text fallback.

| id | scene | key words | provider | label | reason |
|---|---|---|---|---|---|
| s01-1 | a warehouse loading dock with pallets | pallet / forklift | Pixabay | reject | near miss: aerial view of a truck yard, no pallet or forklift visible |
| s01-2 | a warehouse loading dock with pallets | pallet / forklift | Openverse | reject | near miss: loading doors with readable RECEIVING signs, no pallet or forklift |
| s01-3 | a warehouse loading dock with pallets | pallet / forklift | Wikimedia Commons | reject | scene mismatch: wooden pier and mudflats, a person with a camera |
| s01-4 | a warehouse loading dock with pallets | pallet / forklift | DuckDuckGo | accept | warehouse interior with a forklift and pallets |
| s01-5 | a warehouse loading dock with pallets | pallet / forklift | Pixabay | reject | near miss: close-up of stacked blue pallets, no dock or warehouse setting |
| s02-1 | a supermarket checkout with a cashier | cashier / basket | Pixabay | reject | scene mismatch: empty shopping trolleys, no checkout or cashier |
| s02-2 | a supermarket checkout with a cashier | cashier / basket | Openverse | reject | collage of unrelated photos with a readable railway sign |
| s02-3 | a supermarket checkout with a cashier | cashier / basket | Wikimedia Commons | accept | supermarket checkout with a cashier and a customer |
| s02-4 | a supermarket checkout with a cashier | cashier / basket | DuckDuckGo | accept | cashier and customer at a supermarket checkout with groceries |
| s02-5 | a supermarket checkout with a cashier | cashier / basket | Pixabay | reject | computer-generated style render, not a photograph |
| s03-1 | a construction site with workers in helmets | helmet / crane | Pixabay | reject | near miss: posed woman in a timber frame, no helmet or site activity |
| s03-2 | a construction site with workers in helmets | helmet / crane | Openverse | reject | readable company logo on the helmets, prominent branding |
| s03-3 | a construction site with workers in helmets | helmet / crane | Wikimedia Commons | reject | near miss: rebar grid and worker in a cap, no helmet or crane visible |
| s03-4 | a construction site with workers in helmets | helmet / crane | DuckDuckGo | accept | construction site with an excavator and workers in hard hats |
| s03-5 | a construction site with workers in helmets | helmet / crane | Pixabay | reject | uncertain: worker on a frame, helmet not clearly visible, no crane |
| s04-1 | a bus station ticket office | ticket / queue | Pixabay | reject | near miss: street building with a Greek ticket sign, heavy HDR look, prominent text |
| s04-2 | a bus station ticket office | ticket / queue | Openverse | reject | scene mismatch: cinema front with posters and a tram line |
| s04-3 | a bus station ticket office | ticket / queue | Wikimedia Commons | reject | near miss: bus station exterior with prominent name sign, no ticket office |
| s04-4 | a bus station ticket office | ticket / queue | DuckDuckGo | reject | near miss: bus station exterior with prominent name sign, no ticket office or queue |
| s04-5 | a bus station ticket office | ticket / queue | Pixabay | reject | scene mismatch: staged fashion shoot in a railway hall |
| s05-1 | a car repair garage with a mechanic | mechanic / engine | Pixabay | accept | mechanic lying under a car in a garage |
| s05-2 | a car repair garage with a mechanic | mechanic / engine | Openverse | reject | scene mismatch: truck with a crane in a street, no mechanic |
| s05-3 | a car repair garage with a mechanic | mechanic / engine | Wikimedia Commons | reject | near miss: closed garage with a car inside, no mechanic |
| s05-4 | a car repair garage with a mechanic | mechanic / engine | DuckDuckGo | accept | workshop with a car on a lift and two people talking |
| s05-5 | a car repair garage with a mechanic | mechanic / engine | Pixabay | reject | near miss: staged vintage garage display, no mechanic, readable signs |
| s06-1 | a farm field at harvest time | tractor / wheat | Pixabay | accept | combine harvester cutting wheat in a field |
| s06-2 | a farm field at harvest time | tractor / wheat | Openverse | reject | near miss: tractor in a green field, no harvest activity |
| s06-3 | a farm field at harvest time | tractor / wheat | Wikimedia Commons | reject | uncertain: tractor on a country lane, not a field at harvest |
| s06-4 | a farm field at harvest time | tractor / wheat | DuckDuckGo | accept | harvested hay bales in a golden stubble field |
| s06-5 | a farm field at harvest time | tractor / wheat | Pixabay | accept | tractor with a potato harvester in a field |
| s07-1 | a post office counter with parcels | parcel / counter | Pixabay | reject | scene mismatch: decorative mail trunk prop with readable text |
| s07-2 | a post office counter with parcels | parcel / counter | Openverse | reject | scene mismatch: outdoor green letter box with readable text |
| s07-3 | a post office counter with parcels | parcel / counter | Wikimedia Commons | reject | near miss: post office exterior with prominent signs, no counter |
| s07-4 | a post office counter with parcels | parcel / counter | DuckDuckGo | accept | post office hall with service counters and staff |
| s07-5 | a post office counter with parcels | parcel / counter | Pixabay | reject | scene mismatch: delivery van with prominent USPS logo |
| s08-1 | a dentist waiting room with magazines | magazine / patient | Pixabay | reject | uncertain: rows of blue chairs by a window, no magazine or patient, setting unclear |
| s08-2 | a dentist waiting room with magazines | magazine / patient | Openverse | reject | painting or illustration of a dental room, not a photograph |
| s08-3 | a dentist waiting room with magazines | magazine / patient | Wikimedia Commons | reject | scene mismatch: derelict room with a restroom door |
| s08-4 | a dentist waiting room with magazines | magazine / patient | DuckDuckGo | reject | near miss: dental treatment chair, not a waiting room |
| s08-5 | a dentist waiting room with magazines | magazine / patient | Pixabay | reject | scene mismatch: domestic living room with a side table and plants |
| s09-1 | a primary school classroom during a lesson | whiteboard / pupil | Pixabay | reject | uncertain: smiling children in uniform indoors, no classroom or lesson visible |
| s09-2 | a primary school classroom during a lesson | whiteboard / pupil | Openverse | reject | scene mismatch: outdoor handover of desks with soldiers, readable banner |
| s09-3 | a primary school classroom during a lesson | whiteboard / pupil | Wikimedia Commons | reject | scene mismatch: outdoor covered hall with soldiers addressing a crowd |
| s09-4 | a primary school classroom during a lesson | whiteboard / pupil | DuckDuckGo | accept | classroom with a blackboard, teacher and pupils at desks |
| s09-5 | a primary school classroom during a lesson | whiteboard / pupil | Pixabay | accept | classroom with a teacher and pupils at desks |
| s10-1 | a gym with weights and a trainer | dumbbell / trainer | Pixabay | accept | dumbbells and fitness equipment on a mat, gym setting |
| s10-2 | a gym with weights and a trainer | dumbbell / trainer | Openverse | accept | woman using a weight machine in a gym |
| s10-3 | a gym with weights and a trainer | dumbbell / trainer | Wikimedia Commons | accept | busy gym with a trainer helping a man lifting dumbbells |
| s10-4 | a gym with weights and a trainer | dumbbell / trainer | DuckDuckGo | accept | gym with dumbbell racks and training machines |
| s10-5 | a gym with weights and a trainer | dumbbell / trainer | Pixabay | accept | woman lifting dumbbells in a gym mirror |
| s11-1 | a museum gallery with visitors looking at paintings | painting / visitor | Pixabay | reject | uncertain: a woman peeking round a wall, paintings blurred, no clear gallery activity |
| s11-2 | a museum gallery with visitors looking at paintings | painting / visitor | Openverse | reject | scene mismatch: digital mirror effect on legs, not a gallery |
| s11-3 | a museum gallery with visitors looking at paintings | painting / visitor | Wikimedia Commons | reject | scene mismatch: girl walking across a stone plaza |
| s11-4 | a museum gallery with visitors looking at paintings | painting / visitor | DuckDuckGo | accept | gallery with visitors looking at a large painting |
| s11-5 | a museum gallery with visitors looking at paintings | painting / visitor | Pixabay | reject | uncertain: child silhouette in front of a blurred painted panorama |
| s12-1 | a laundry room with washing machines | washing machine / laundry basket | Pixabay | reject | uncertain: woman loading a washer, image looks computer generated |
| s12-2 | a laundry room with washing machines | washing machine / laundry basket | Openverse | accept | coin laundry with rows of washing machines and a laundry basket |
| s12-3 | a laundry room with washing machines | washing machine / laundry basket | DuckDuckGo | reject | computer render of a laundry room, not a photograph |
| s12-4 | a laundry room with washing machines | washing machine / laundry basket | Pixabay | accept | laundry with washing machines and dryers |
| s12-5 | a laundry room with washing machines | washing machine / laundry basket | Openverse | accept | laundry with washing machines and dryers |

Totals: 60 candidates, 21 accept, 39 reject.
