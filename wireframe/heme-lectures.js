// Last year's (2025-26) Heme/Onc sessions, titles only, by week. Numbers match each slide file's "lectures".
// Used by module.html and quiz.html. Replace with this year's list when the block posts.
window.HEME_LECTURES = [
  [1,'01-02','Neoplasia I and II'],[1,'03','Neoplasia III'],[1,'04','RBC Structure and Function'],[1,'05','Introduction to Anemia and Hemolytic Anemias'],
  [1,'06','Hemolytic Anemias II and Other Anemias'],[1,'07','Hemoglobinopathies and Thalassemias'],[1,'08','Nutritional Anemias I'],[1,'09','Nutritional Anemias II'],
  [1,'10','Non-Neoplastic WBC Disorders'],[1,'01A','RBC Application Session'],[1,'01B','Red Blood Cell Cases'],
  [2,'11-12','Principles of Chemotherapy'],[2,'13','Tumor Immunology'],[2,'14','Clinical Aspects of New Cancer Therapeutics'],[2,'15','Stem Cell Disorders'],
  [2,'16','Chronic Myeloproliferative Disorders'],[2,'17','Acute Leukemia'],[2,'18','Paraneoplasia'],[2,'02A','Blood Banking and Immunohematology'],[2,'02B','WBC Cases'],
  [3,'19','Immunoproliferative Disorders'],[3,'20','Pharmacology of Lymphoproliferative Disorders'],[3,'21-22','Malignant Lymphomas'],[3,'23','Coagulation Disorders I'],
  [3,'24','Coagulation Disorders II'],[3,'03A','Lymphoproliferative Disorder Cases'],
  [4,'25','Growth Factor Therapy'],[4,'26','Factor Replacement Therapy'],[4,'27','Platelet Disorders'],[4,'28','Thrombophilic Disorders'],
  [4,'29-30','Anticoagulant, Antiplatelet and Thrombolytic Therapy'],[4,'04A','Bleeding Disorders Cases'],[4,'04B','Pharmacology Review'],
  [5,'05A','Anemia Review'],[5,'05B','WBC Disorders Review'],[5,'05C','Bleeding Disorders Review']];
// The slide files in content/heme-onc/slides/. The real build would read an index.
window.HEME_SLIDES = ['heme-blood-smear-normal','heme-smear-red-cell-findings','heme-bone-marrow-normal','heme-leukemia-smears',
  'heme-plasma-cell-myeloma','heme-lymph-node-normal','heme-spleen-normal','heme-neoplasia-basics'];
window.loadHemeSlides = ids => Promise.all((ids || window.HEME_SLIDES).map(id =>
  fetch(`../content/heme-onc/slides/${id}.json`).then(r => r.json()).catch(() => null))).then(l => l.filter(Boolean));
