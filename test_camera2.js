const View = [15, 20, -15]; // Camera back to origin
// actually View is looking vector (-pos) -> (-px, -py, -pz)
// if pos is [-15, -20, 15] 
var pos = [-15, -20, 15];
var viewDir = [-pos[0], -pos[1], -pos[2]]; 
// normalize viewDir
var len = Math.sqrt(viewDir[0]**2 + viewDir[1]**2 + viewDir[2]**2);
viewDir = [viewDir[0]/len, viewDir[1]/len, viewDir[2]/len];

var up = [0, 0, 1];
// right = viewDir x up
var right = [
    viewDir[1]*up[2] - viewDir[2]*up[1],
    viewDir[2]*up[0] - viewDir[0]*up[2],
    viewDir[0]*up[1] - viewDir[1]*up[0]
];
// camUp = right x viewDir
var camUp = [
    right[1]*viewDir[2] - right[2]*viewDir[1],
    right[2]*viewDir[0] - right[0]*viewDir[2],
    right[0]*viewDir[1] - right[1]*viewDir[0]
];
// project +X (1,0,0) to screen: X = dot(X, right), Y = dot(X, camUp)
console.log("+X screen:", [right[0], camUp[0]]);
console.log("+Y screen:", [right[1], camUp[1]]);
console.log("+Z screen:", [right[2], camUp[2]]);

// We want +X screen to be positive X, negative Y (bottom right)
// We want +Y screen to be positive X, positive Y (top right)
