module.exports = function svgText(source) {
  return 'export default ' + JSON.stringify(source) + ';';
};
