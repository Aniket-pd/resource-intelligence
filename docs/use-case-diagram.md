# Use Case Diagram

This diagram reflects the current behavior of the Resource Intelligence app in [src/App.tsx](/Users/aniket/Documents/Personal%20Project/resource-intelligence/src/App.tsx:1) and [server.ts](/Users/aniket/Documents/Personal%20Project/resource-intelligence/server.ts:1).

Note: the code imports Gemini, but the current processing flow uses mocked scoring logic during analysis.

```mermaid
flowchart LR
  field[Field Officer / Data Entry User]
  coord[Operations Coordinator]
  admin[System Admin]
  fire[(Firebase Firestore)]
  maps[Google Maps]
  ai[Priority Analysis Engine<br/>currently mocked]

  subgraph system["Resource Intelligence System"]
    uc1((Upload CSV Data))
    uc2((Enter Incident Manually))
    uc3((Store Raw Incident Data))
    uc4((Process Incident Queue))
    uc5((Generate Priority Score))
    uc6((Create Prioritized Area Records))
    uc7((View Dashboard))
    uc8((View Priority Map))
    uc9((View Priority Queue))
    uc10((View Resource Availability))
    uc11((Allocate Resources))
    uc12((Reset Workflow Data))
  end

  field --> uc1
  field --> uc2
  uc1 --> uc3
  uc2 --> uc3
  uc3 --> fire

  coord --> uc4
  uc4 --> uc5
  uc5 --> ai
  uc5 --> uc6
  uc6 --> fire

  coord --> uc7
  coord --> uc8
  coord --> uc9
  coord --> uc10
  coord --> uc11

  uc7 --> fire
  uc8 --> fire
  uc8 --> maps
  uc9 --> fire
  uc10 --> fire
  uc11 --> fire

  admin --> uc12
  uc12 --> fire
```

## Main Actors

- `Field Officer / Data Entry User`: uploads CSVs or submits incident reports manually.
- `Operations Coordinator`: reviews analyzed areas, map insights, priority rankings, and resource levels, then allocates resources.
- `System Admin`: resets workflow data to start a new cycle.

## Main Use Cases

- `Upload CSV Data`: bulk intake of raw area reports.
- `Enter Incident Manually`: single incident submission from the UI form.
- `Process Incident Queue`: step 2 workflow that processes pending raw reports.
- `Generate Priority Score`: assigns urgency, score, and reason for each area.
- `View Dashboard`: sees top priority area, suggested action, and summary.
- `View Priority Map`: inspects area locations on the embedded map.
- `View Priority Queue`: reviews ranked affected areas.
- `View Resource Availability`: checks current stock of volunteers and supplies.
- `Allocate Resources`: reduces available stock for a selected resource.
- `Reset Workflow Data`: clears processed and raw area data.
