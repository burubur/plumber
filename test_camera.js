const View = [15, -15, -15];
const Up = [0, 1, 0];
const R = [View[1]*Up[2] - View[2]*Up[1], View[2]*Up[0] - View[0]*Up[2], View[0]*Up[1] - View[1]*Up[0]];
console.log("R: ", R);
const U = [R[1]*View[2] - R[2]*View[1], R[2]*View[0] - R[0]*View[2], R[0]*View[1] - R[1]*View[0]];
console.log("U_scr: ", U);
console.log("+X R:", 1*R[0], "+X U_scr:", 1*U[0]);
console.log("+Z R:", 1*R[2], "+Z U_scr:", 1*U[2]);
